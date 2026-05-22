package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx       context.Context
	programs  map[string]*ProgramInfo
	processes map[string]*exec.Cmd
	mu        sync.RWMutex
}

type ProgramInfo struct {
	Name        string `json:"name"`
	Path        string `json:"path"`
	IsRunning   bool   `json:"isRunning"`
	PID         int    `json:"pid"`
	LastStarted int64  `json:"lastStarted"` // Use Unix timestamp instead of time.Time
	LastStopped int64  `json:"lastStopped"` // Use Unix timestamp instead of time.Time
	LogOutput   string `json:"logOutput"`
}

func NewApp() *App {
	return &App{
		programs:  make(map[string]*ProgramInfo),
		processes: make(map[string]*exec.Cmd),
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

// SelectFolder opens a folder selection dialog
func (a *App) SelectFolder() (string, error) {
	folder, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select Folder with Go Programs",
	})
	if err != nil {
		return "", err
	}

	if folder == "" {
		return "", nil
	}

	// Scan for Go programs
	err = a.ScanPrograms(folder)
	if err != nil {
		return "", err
	}

	return folder, nil
}

// ScanPrograms scans a folder for Go executables
func (a *App) ScanPrograms(folderPath string) error {
	a.mu.Lock()
	defer a.mu.Unlock()

	// Clear existing programs
	a.programs = make(map[string]*ProgramInfo)

	entries, err := os.ReadDir(folderPath)
	if err != nil {
		return err
	}

	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}

		fullPath := filepath.Join(folderPath, entry.Name())

		// Check if it's an executable file
		info, err := entry.Info()
		if err != nil {
			continue
		}

		// Check if file is executable on Unix-like systems
		if info.Mode()&0111 != 0 {
			program := &ProgramInfo{
				Name:      entry.Name(),
				Path:      fullPath,
				IsRunning: false,
				LogOutput: "",
			}

			a.programs[entry.Name()] = program
		}
	}

	return nil
}

// GetPrograms returns the list of programs
func (a *App) GetPrograms() []ProgramInfo {
	a.mu.RLock()
	defer a.mu.RUnlock()

	programs := make([]ProgramInfo, 0, len(a.programs))
	for _, prog := range a.programs {
		programs = append(programs, *prog)
	}
	return programs
}

// RunProgram starts a program
func (a *App) RunProgram(name string) error {
	a.mu.Lock()
	program, exists := a.programs[name]
	a.mu.Unlock()

	if !exists {
		return fmt.Errorf("program %s not found", name)
	}

	if program.IsRunning {
		return fmt.Errorf("program %s is already running", name)
	}

	// Create command
	cmd := exec.Command(program.Path)
	cmd.Dir = filepath.Dir(program.Path)

	// Capture output
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}

	stderr, err := cmd.StderrPipe()
	if err != nil {
		return err
	}

	// Start the program
	err = cmd.Start()
	if err != nil {
		return err
	}

	// Store process
	a.mu.Lock()
	a.processes[name] = cmd
	program.IsRunning = true
	program.PID = cmd.Process.Pid
	program.LastStarted = time.Now().Unix()
	a.mu.Unlock()

	// Read output in goroutine
	go func() {
		buf := make([]byte, 1024)
		for {
			n, err := stdout.Read(buf)
			if n > 0 {
				a.appendLog(name, string(buf[:n]))
			}
			if err != nil {
				break
			}
		}

		for {
			n, err := stderr.Read(buf)
			if n > 0 {
				a.appendLog(name, "[ERROR] "+string(buf[:n]))
			}
			if err != nil {
				break
			}
		}

		// Wait for process to finish
		cmd.Wait()

		// Update status
		a.mu.Lock()
		if p, exists := a.programs[name]; exists {
			p.IsRunning = false
			p.LastStopped = time.Now().Unix()
		}
		delete(a.processes, name)
		a.mu.Unlock()
	}()

	return nil
}

// StopProgram stops a running program
func (a *App) StopProgram(name string) error {
	a.mu.RLock()
	program, exists := a.programs[name]
	a.mu.RUnlock()

	if !exists {
		return fmt.Errorf("program %s not found", name)
	}

	if !program.IsRunning {
		return fmt.Errorf("program %s is not running", name)
	}

	a.mu.RLock()
	cmd, exists := a.processes[name]
	a.mu.RUnlock()

	if exists && cmd.Process != nil {
		// Send SIGTERM first for graceful shutdown
		err := cmd.Process.Signal(syscall.SIGTERM)
		if err != nil {
			// If SIGTERM fails, try SIGKILL
			cmd.Process.Kill()
		}

		// Wait a bit for graceful shutdown
		time.Sleep(2 * time.Second)

		// Force kill if still running
		if cmd.ProcessState == nil || !cmd.ProcessState.Exited() {
			cmd.Process.Kill()
		}
	}

	return nil
}

// appendLog appends output to program log
func (a *App) appendLog(name string, output string) {
	a.mu.Lock()
	defer a.mu.Unlock()

	if program, exists := a.programs[name]; exists {
		program.LogOutput += output
		// Keep last 10KB of logs
		if len(program.LogOutput) > 10240 {
			program.LogOutput = program.LogOutput[len(program.LogOutput)-10240:]
		}
	}
}

// GetProgramLog returns the log output for a program
func (a *App) GetProgramLog(name string) string {
	a.mu.RLock()
	defer a.mu.RUnlock()

	if program, exists := a.programs[name]; exists {
		return program.LogOutput
	}
	return ""
}

// ClearProgramLog clears the log for a program
func (a *App) ClearProgramLog(name string) {
	a.mu.Lock()
	defer a.mu.Unlock()

	if program, exists := a.programs[name]; exists {
		program.LogOutput = ""
	}
}
