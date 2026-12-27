// Only operations used by the local listing and backup repositories.
// A caller supplies the parameters and read shape at the SQL boundary.
declare module 'better-sqlite3' {
  export interface Statement<Args extends unknown[], Result> {
    get(...values: Args): Result | undefined;
    all(...values: Args): Result[];
    iterate(...values: Args): IterableIterator<Result>;
    run(...values: Args): {changes:number, lastInsertRowid:number | bigint};
  }
  export default class Database {
    constructor(path: string, options?: {fileMustExist:true, timeout?:number, readonly?:boolean});
    readonly memory:boolean;
    readonly name:string;
    exec(sql:string): this;
    prepare<Args extends unknown[], Result = unknown>(sql:string): Statement<Args,Result>;
    transaction<Args extends unknown[],T>(work:(...args:Args)=>T): {(...args:Args):T; immediate(...args:Args):T; deferred(...args:Args):T};
    function<Args extends unknown[]>(name:string, options:{deterministic:true},
      work: (...args:Args)=>string|number|null): this;
    function(name:string, work:(value:string)=>string|number|null): this;
    aggregate<State>(name:string, options:{
      start():State;
      step(state:State, value:string):State;
      result(state:State):string;
    }): this;
    pragma(sql:'user_version',options:{simple:true}):number;
    pragma(sql:'quick_check'|'quick_check(1)',options:{simple:true}):string;
    pragma(sql:'foreign_keys'|'synchronous',options:{simple:true}):number;
    pragma(sql:'journal_mode',options:{simple:true}):string;
    pragma(sql:string):unknown;
    backup(path:string):Promise<{totalPages:number;remainingPages:number}>;
    close():this;
  }
}
