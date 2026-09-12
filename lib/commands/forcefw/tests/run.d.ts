import { SfCommand } from '@salesforce/sf-plugins-core';
export default class Run extends SfCommand<void> {
    static readonly summary: any;
    static readonly description: any;
    static readonly examples: any;
    static readonly flags: {
        'target-org': any;
        'output-file': any;
        sequential: any;
        verbose: any;
    };
    private verbose;
    private sequential;
    private static getOutputFile;
    run(): Promise<void>;
    private runTests;
    private runTestsSync;
    private getAllTestClasses;
}
