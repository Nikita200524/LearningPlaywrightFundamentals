import {test, expect} from '@playwright/test';

test.skip('test', async ({page}) => {
//never execute this test case, it will be skipped
});

// test.only('login as nikita', async ({page}) => {
// //execute only this test case, all other test cases will be skipped
// await page.goto('https://app.thetestingacademy.com/playwright/multiple_element_filter');        
// });

test.fail('cart total is wrong', async ({page}) => {
//to test negative scenarios//this test case is expected to fail, if it passes, it will be marked as failed
expect(1).toBe(2);
});

test.fixme('upload 2 gb file', async ({page}) => {
//skipped but flagged as "needs fixing"

});

test("full regression report", async ({page}) => {

    test.slow();
console.log(test.info().timeout); // 90000 instead of 30000   

});

test("Mobile Layout", async ({page,browserName}) => {
    test.fixme(browserName === 'firefox', 'Mobile layout is not supported in Firefox');
});


