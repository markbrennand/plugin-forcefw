/*
 * Copyright 2025, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { exit } from 'node:process';
import { SfCommand, Flags } from '@salesforce/sf-plugins-core';
import { Messages } from '@salesforce/core';
import { TestService } from '@salesforce/apex-node/lib/src/tests/testService.js';
import { TestLevel, ApexTestResultOutcome, } from '@salesforce/apex-node/lib/src/tests/types.js';
import { getFailures, toTestFailure, getFile, saveResults, caselessCompareString, caselessCompareTestFailure, } from '../../../shared/apex/helper.js';
Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('@markbrennand/sf-plugin-forcefw', 'forcefw.tests.run');
export default class Run extends SfCommand {
    static summary = messages.getMessage('summary');
    static description = messages.getMessage('description');
    static examples = messages.getMessages('examples');
    static flags = {
        'target-org': Flags.optionalOrg(),
        'output-file': Flags.file({
            summary: messages.getMessage('flags.output-file.summary'),
            char: 'f'
        }),
        sequential: Flags.boolean({
            summary: messages.getMessage('flags.sequential.summary'),
            char: 's',
            default: false
        }),
        verbose: Flags.boolean({
            summary: messages.getMessage('flags.verbose.summary'),
            char: 'v',
            default: false
        })
    };
    verbose = false;
    sequential = false;
    static getOutputFile(name) {
        if (name) {
            const outputFile = getFile(name);
            if (!outputFile) {
                console.error('Filename ' + name + ' must have a .csv or .json suffix'); // eslint-disable-line no-console
                exit(1);
            }
            return outputFile;
        }
        else {
            return undefined;
        }
    }
    async run() {
        const { flags } = await this.parse(Run);
        this.verbose = flags.verbose;
        this.sequential = flags.sequential;
        const outputFile = Run.getOutputFile(flags['output-file'] ?? '');
        const connection = flags['target-org'].getConnection('67.0');
        let results = await this.runTests(connection);
        if (!this.sequential) {
            const reRunClasses = results
                .filter((test) => test.message?.match('.*UNABLE_TO_LOCK_ROW.*'))
                .map((test) => test.className)
                .filter((value, index, array) => array.indexOf(value) === index)
                .sort(caselessCompareString);
            if (this.verbose && reRunClasses.length > 0) {
                this.log('-- following tests will be re-run: ' + reRunClasses.join(', '));
            }
            const nonReRunnableFailures = results
                .filter((test) => !test.message?.includes('UNABLE_TO_LOCK_ROW'))
                .sort(caselessCompareTestFailure);
            if (reRunClasses.length > 0) {
                results = await this.runTestsSync(new TestService(connection), reRunClasses, nonReRunnableFailures);
            }
        }
        const hasErrors = results.length > 0;
        if (hasErrors) {
            if (outputFile) {
                saveResults(outputFile, results);
            }
            if (this.verbose) {
                this.log('-- failures');
                for (const result of results) {
                    if (result.outcome === ApexTestResultOutcome.Skip) {
                        this.log(result.className + '.' + result.methodName + '() was skipped');
                    }
                    else if (result.outcome === ApexTestResultOutcome.CompileFail) {
                        this.log(result.className + '.' + result.methodName + '() could not be compiled');
                    }
                    else {
                        this.log(result.className + '.' + result.methodName + '() failed with error ' + result.message);
                    }
                }
            }
        }
        this.log(hasErrors ? '' + results.length + ' test(s) failed.' : 'All tests passed');
        exit(hasErrors ? 1 : 0);
    }
    async runTests(connection) {
        if (this.verbose) {
            if (this.sequential) {
                this.log('-- starting synchronous tests');
            }
            else {
                this.log('-- starting asynchronous tests');
            }
        }
        let results = [];
        if (this.sequential) {
            const allTestClasses = await this.getAllTestClasses(connection);
            results = await this.runTestsSync(new TestService(connection), allTestClasses, []);
        }
        else {
            const asyncConfig = { skipCodeCoverage: true, testLevel: TestLevel.RunLocalTests };
            const asyncResult = (await new TestService(connection).runTestAsynchronous(asyncConfig));
            results = getFailures(asyncResult.tests).map(test => toTestFailure(test));
        }
        if (this.verbose) {
            if (this.sequential) {
                this.log('-- synchronous tests finished with ' + results.length + ' failure(s)');
            }
            else {
                this.log('-- asynchronous tests finished with ' + results.length + ' failure(s)');
            }
        }
        return results;
    }
    async runTestsSync(service, reRunClasses, results) {
        let allResults = results;
        for (const classToRun of reRunClasses) {
            const syncConfig = {
                testLevel: TestLevel.RunSpecifiedTests,
                skipCodeCoverage: true,
                tests: [{ className: classToRun }],
            };
            if (this.verbose) {
                this.log('-- running ' + classToRun + ' tests synchronously');
            }
            const syncResult = (await service.runTestSynchronous(syncConfig)); // eslint-disable-line no-await-in-loop
            const failures = getFailures(syncResult.tests).map(test => toTestFailure(test));
            if (this.verbose) {
                this.log('-- synchronous tests finished with ' + failures.length + ' failures');
            }
            allResults = [...allResults, ...failures];
        }
        return allResults;
    }
    async getAllTestClasses(conn) {
        const soql = `
      SELECT Id, Name, Status, Body
      FROM ApexClass
      WHERE Status = 'Active'
      AND NamespacePrefix = ''
      ORDER BY Name
    `;
        let result = await conn.tooling.query(soql);
        const testClassNames = [];
        while (true) {
            for (const apexClass of result.records) {
                const body = apexClass.Body || '';
                if (/@IsTest\b/i.test(body) || /\btestMethod\b/i.test(body)) {
                    testClassNames.push(apexClass.Name);
                }
            }
            if (result.done || !result.nextRecordsUrl) {
                break;
            }
            result = await conn.tooling.queryMore(result.nextRecordsUrl);
        }
        return testClassNames;
    }
}
//# sourceMappingURL=run.js.map