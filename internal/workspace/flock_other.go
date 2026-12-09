//go:build windows

package workspace

type fileLock struct{}

func acquireFileLock(string) (*fileLock, error) {
	return &fileLock{}, nil
}

func (*fileLock) Release() {}
