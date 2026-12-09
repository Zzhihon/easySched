package ipc

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestServerClientRoundTripAndStaleCleanup(t *testing.T) {
	// Keep Unix socket path short enough for macOS 104-byte sun_path limit.
	dir, err := os.MkdirTemp("/tmp", "snipc-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	sock := filepath.Join(dir, "ipc.sock")

	// Simulate a stale leftover socket file from a crashed process.
	if err := os.WriteFile(sock, []byte("stale"), 0o600); err != nil {
		t.Fatal(err)
	}

	srv, err := Start(sock, "0.3.3-test", func(method string, params json.RawMessage) (any, error) {
		switch method {
		case "echo":
			var in map[string]string
			if err := json.Unmarshal(params, &in); err != nil {
				return nil, err
			}
			return in, nil
		case "fail":
			return nil, errors.New("boom")
		default:
			return nil, errors.New("unknown")
		}
	})
	if err != nil {
		t.Fatalf("Start: %v", err)
	}

	client := NewClient(sock)
	ping, err := client.Ping()
	if err != nil || !ping.OK || ping.Version != "0.3.3-test" || ping.PID == 0 {
		t.Fatalf("Ping: %+v, err=%v", ping, err)
	}

	var out map[string]string
	if err := client.Call("echo", map[string]string{"msg": "hello"}, &out); err != nil {
		t.Fatalf("Call echo: %v", err)
	}
	if out["msg"] != "hello" {
		t.Fatalf("echo got %+v", out)
	}

	if err := client.Call("fail", nil, nil); err == nil || err.Error() != "boom" {
		t.Fatalf("expected boom error, got %v", err)
	}

	if err := srv.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if _, err := os.Stat(sock); !os.IsNotExist(err) {
		t.Errorf("socket file still exists after Close")
	}
	if _, err := client.Ping(); !errors.Is(err, ErrUnavailable) {
		t.Errorf("expected ErrUnavailable after Close, got %v", err)
	}
}
