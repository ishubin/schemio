import expect from 'expect';
import { forEach } from '../../../src/ui/collections';
import { patchTestData } from '../../data/patch/patch-test-data';
import { generatePatchStatistic } from '../../../src/ui/scheme/patching/PatchStatistic';

describe('PatchStatistic.generatePatchStatistic', () => {
    forEach(patchTestData, testData => {
        it(`should generate statistic for patch "${testData.name}"`, () => {
            const stat = generatePatchStatistic(testData.patch);
            expect(stat).toStrictEqual(testData.stats);
        });
    });
});
