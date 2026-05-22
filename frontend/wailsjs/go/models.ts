export namespace main {
	
	export class ProgramInfo {
	    name: string;
	    path: string;
	    isRunning: boolean;
	    pid: number;
	    lastStarted: number;
	    lastStopped: number;
	    logOutput: string;
	
	    static createFrom(source: any = {}) {
	        return new ProgramInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.isRunning = source["isRunning"];
	        this.pid = source["pid"];
	        this.lastStarted = source["lastStarted"];
	        this.lastStopped = source["lastStopped"];
	        this.logOutput = source["logOutput"];
	    }
	}

}

