import { SfCommand } from '@salesforce/sf-plugins-core';
export default class Purge extends SfCommand<void> {
    static readonly summary: any;
    static readonly description: any;
    static readonly examples: any;
    static readonly flags: {
        'target-org': any;
        verbose: any;
        limit: any;
    };
    private verbose;
    run(): Promise<void>;
}
