package ipc

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Handler handles one JSON-RPC style method invocation coming over the Unix socket.
type Handler func(method string, params json.RawMessage) (any, error)

// Request is the JSON payload sent to POST /rpc.
type Request struct {
	Method string          `json:"method"`
	Params json.RawMessage `json:"params,omitempty"`
}

// Response is the JSON envelope returned by POST /rpc.
type Response struct {
	OK     bool            `json:"ok"`
	Result json.RawMessage `json:"result,omitempty"`
	Error  string          `json:"error,omitempty"`
}

// PingInfo is returned by GET /ping for fast liveness detection.
type PingInfo struct {
	OK      bool   `json:"ok"`
	Version string `json:"version"`
	PID     int    `json:"pid"`
}

// SocketPath returns the canonical IPC Unix socket path inside a user data directory.
func SocketPath(dataDir string) string {
	return filepath.Join(dataDir, "ipc.sock")
}

// Server exposes a local-only Unix domain socket server backed by the running desktop app.
type Server struct {
	socketPath string
	listener   net.Listener
	httpServer *http.Server
}

// Start binds socketPath (cleaning up stale sockets from crashed runs) and serves
// JSON RPC calls until Close is called.
func Start(socketPath string, version string, handler Handler) (*Server, error) {
	if err := os.MkdirAll(filepath.Dir(socketPath), 0o755); err != nil {
		return nil, fmt.Errorf("create ipc dir: %w", err)
	}
	// If a socket file exists, check whether an active server is listening before removing it.
	if _, err := os.Stat(socketPath); err == nil {
		conn, dialErr := net.DialTimeout("unix", socketPath, 200*time.Millisecond)
		if dialErr == nil {
			_ = conn.Close()
			return nil, fmt.Errorf("ipc socket already active at %s", socketPath)
		}
		_ = os.Remove(socketPath)
	}

	ln, err := net.Listen("unix", socketPath)
	if err != nil {
		return nil, fmt.Errorf("listen unix %s: %w", socketPath, err)
	}
	// Restrict socket access strictly to the current OS user.
	_ = os.Chmod(socketPath, 0o600)

	mux := http.NewServeMux()
	mux.HandleFunc("/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(PingInfo{
			OK:      true,
			Version: version,
			PID:     os.Getpid(),
		})
	})
	mux.HandleFunc("/rpc", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(Response{OK: false, Error: "method not allowed"})
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(Response{OK: false, Error: err.Error()})
			return
		}
		var req Request
		if err := json.Unmarshal(body, &req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(Response{OK: false, Error: "invalid request json"})
			return
		}
		res, err := handler(req.Method, req.Params)
		if err != nil {
			_ = json.NewEncoder(w).Encode(Response{OK: false, Error: err.Error()})
			return
		}
		raw, err := json.Marshal(res)
		if err != nil {
			_ = json.NewEncoder(w).Encode(Response{OK: false, Error: err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(Response{OK: true, Result: raw})
	})

	srv := &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	s := &Server{
		socketPath: socketPath,
		listener:   ln,
		httpServer: srv,
	}
	go func() {
		_ = srv.Serve(ln)
	}()
	return s, nil
}

// SocketPath returns the bound Unix socket path.
func (s *Server) SocketPath() string {
	if s == nil {
		return ""
	}
	return s.socketPath
}

// Close stops accepting IPC connections and removes the Unix socket file.
func (s *Server) Close() error {
	if s == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	err := s.httpServer.Shutdown(ctx)
	_ = s.listener.Close()
	_ = os.Remove(s.socketPath)
	return err
}

// ErrUnavailable indicates the desktop app IPC socket is not running.
var ErrUnavailable = errors.New("desktop ipc unavailable")

// Client sends JSON-RPC requests over the desktop app's Unix domain socket.
type Client struct {
	socketPath string
	httpClient *http.Client
}

// NewClient creates an IPC client targeting socketPath.
func NewClient(socketPath string) *Client {
	dialer := &net.Dialer{Timeout: 800 * time.Millisecond}
	return &Client{
		socketPath: socketPath,
		httpClient: &http.Client{
			Timeout: 15 * time.Second,
			Transport: &http.Transport{
				DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
					return dialer.DialContext(ctx, "unix", socketPath)
				},
			},
		},
	}
}

// Ping checks whether a live SchedNautix GUI instance is listening on the socket.
func (c *Client) Ping() (PingInfo, error) {
	if c == nil || c.socketPath == "" {
		return PingInfo{}, ErrUnavailable
	}
	resp, err := c.httpClient.Get("http://unix/ping")
	if err != nil {
		return PingInfo{}, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return PingInfo{}, fmt.Errorf("%w: status %d", ErrUnavailable, resp.StatusCode)
	}
	var info PingInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return PingInfo{}, err
	}
	return info, nil
}

// Call invokes a remote RPC method on the live GUI app and decodes the result into out.
func (c *Client) Call(method string, params any, out any) error {
	if c == nil || c.socketPath == "" {
		return ErrUnavailable
	}
	var rawParams json.RawMessage
	if params != nil {
		b, err := json.Marshal(params)
		if err != nil {
			return err
		}
		rawParams = b
	}
	payload, err := json.Marshal(Request{Method: method, Params: rawParams})
	if err != nil {
		return err
	}
	resp, err := c.httpClient.Post("http://unix/rpc", "application/json", bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()

	var env Response
	if err := json.NewDecoder(resp.Body).Decode(&env); err != nil {
		return fmt.Errorf("decode ipc response: %w", err)
	}
	if !env.OK {
		return errors.New(env.Error)
	}
	if out != nil && len(env.Result) > 0 && string(env.Result) != "null" {
		if err := json.Unmarshal(env.Result, out); err != nil {
			return fmt.Errorf("decode ipc result: %w", err)
		}
	}
	return nil
}
