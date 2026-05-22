import { useState, useEffect } from 'react';
import './App.css';

// Define types manually until bindings are generated
interface ProgramInfo {
  name: string;
  path: string;
  isRunning: boolean;
  pid: number;
  lastStarted: number;
  lastStopped: number;
  logOutput: string;
}

// These will be injected by Wails
declare global {
  interface Window {
    go: {
      main: {
        App: {
          SelectFolder: () => Promise<string>;
          GetPrograms: () => Promise<ProgramInfo[]>;
          RunProgram: (name: string) => Promise<void>;
          StopProgram: (name: string) => Promise<void>;
          GetProgramLog: (name: string) => Promise<string>;
          ClearProgramLog: (name: string) => Promise<void>;
        };
      };
    };
  }
}

function App() {
  const [programs, setPrograms] = useState<ProgramInfo[]>([]);
  const [selectedProgram, setSelectedProgram] = useState<ProgramInfo | null>(null);
  const [currentFolder, setCurrentFolder] = useState<string>('');
  const [logContent, setLogContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  // Helper to call Wails methods
  const callWails = async (method: string, ...args: any[]) => {
    // @ts-ignore
    const fn = window.go.main.App[method];
    if (!fn) {
      console.error(`Method ${method} not found`);
      return;
    }
    return await fn(...args);
  };

  useEffect(() => {
    loadPrograms();
    
    const interval = setInterval(() => {
      loadPrograms();
    }, 2000);
    
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (selectedProgram) {
      loadLog(selectedProgram.name);
    }
  }, [selectedProgram]);

  const loadPrograms = async () => {
    try {
      const progs = await callWails('GetPrograms');
      if (progs) {
        setPrograms(progs);
        
        if (selectedProgram) {
          const updated = progs.find((p: ProgramInfo) => p.name === selectedProgram.name);
          if (updated) {
            setSelectedProgram(updated);
          }
        }
      }
    } catch (error) {
      console.error('Failed to load programs:', error);
    }
  };

  const loadLog = async (programName: string) => {
    try {
      const log = await callWails('GetProgramLog', programName);
      setLogContent(log || '');
    } catch (error) {
      console.error('Failed to load log:', error);
    }
  };

  const handleSelectFolder = async () => {
    setLoading(true);
    try {
      const folder = await callWails('SelectFolder');
      if (folder) {
        setCurrentFolder(folder);
        await loadPrograms();
      }
    } catch (error) {
      console.error('Failed to select folder:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleRunProgram = async (program: ProgramInfo) => {
    try {
      await callWails('RunProgram', program.name);
      await loadPrograms();
    } catch (error) {
      console.error('Failed to run program:', error);
      alert(`Failed to run ${program.name}: ${error}`);
    }
  };

  const handleStopProgram = async (program: ProgramInfo) => {
    try {
      await callWails('StopProgram', program.name);
      await loadPrograms();
    } catch (error) {
      console.error('Failed to stop program:', error);
      alert(`Failed to stop ${program.name}: ${error}`);
    }
  };

  const handleClearLog = async () => {
    if (selectedProgram) {
      await callWails('ClearProgramLog', selectedProgram.name);
      setLogContent('');
    }
  };

  const formatTimestamp = (timestamp: number) => {
    if (timestamp === 0) return 'Never';
    return new Date(timestamp * 1000).toLocaleString();
  };

  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <div className="logo">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <h1>Process Manager</h1>
          </div>
          <button onClick={handleSelectFolder} disabled={loading} className="btn-primary">
            {loading ? 'Scanning...' : '📁 Select Folder'}
          </button>
        </div>
        {currentFolder && <div className="current-folder">📂 {currentFolder}</div>}
      </header>

      <div className="main-container">
        <div className="programs-panel">
          <div className="panel-header">
            <h2>Applications</h2>
            <span className="program-count">{programs.length} total</span>
          </div>
          
          {programs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">📁</div>
              <p>No programs found</p>
              <p className="empty-sub">Select a folder containing executable files</p>
            </div>
          ) : (
            <div className="programs-list">
              {programs.map((program) => (
                <div
                  key={program.name}
                  className={`program-card ${selectedProgram?.name === program.name ? 'selected' : ''}`}
                  onClick={() => setSelectedProgram(program)}
                >
                  <div className="program-status-icon">
                    <div className={`status-dot ${program.isRunning ? 'running' : 'stopped'}`}></div>
                  </div>
                  <div className="program-details">
                    <div className="program-name">{program.name}</div>
                    {program.isRunning && program.pid > 0 && (
                      <div className="program-pid">PID: {program.pid}</div>
                    )}
                  </div>
                  <div className="program-actions">
                    {!program.isRunning ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRunProgram(program);
                        }}
                        className="btn-run"
                      >
                        ▶ Run
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStopProgram(program);
                        }}
                        className="btn-stop"
                      >
                        ⏹ Stop
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="logs-panel">
          {selectedProgram ? (
            <>
              <div className="panel-header">
                <h2>Logs: {selectedProgram.name}</h2>
                <div className="logs-actions">
                  <button onClick={() => loadLog(selectedProgram.name)} className="btn-icon" title="Refresh">
                    🔄
                  </button>
                  <button onClick={handleClearLog} className="btn-icon" title="Clear">
                    🗑
                  </button>
                </div>
              </div>
              <div className="logs-content">
                <pre className="log-output">
                  {logContent || '✨ No output yet. Program logs will appear here...'}
                </pre>
              </div>
              <div className="log-footer">
                {selectedProgram.lastStarted > 0 && (
                  <div className="log-meta">
                    <span>🟢 Started: {formatTimestamp(selectedProgram.lastStarted)}</span>
                    {selectedProgram.lastStopped > 0 && (
                      <span>🔴 Stopped: {formatTimestamp(selectedProgram.lastStopped)}</span>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">📄</div>
              <p>No application selected</p>
              <p className="empty-sub">Click on an application to view its logs</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;