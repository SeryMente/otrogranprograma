const {test,expect}=require('@playwright/test');
const {mockPublic}=require('./lib/finance-fixture.cjs');
for(const [width,height] of [[390,844],[1280,900]]){
  test('communication embeds the canonical public ledger '+width+'x'+height,async({page})=>{
    await page.setViewportSize({width,height});
    await mockPublic(page);
    await page.goto('http://127.0.0.1:4173/comunicacion/',{waitUntil:'domcontentloaded'});
    await expect(page.locator('#transparencia .transparency-link')).toHaveAttribute('href','../transparencia.html');
    await expect(page.locator('#transparency-frame')).toHaveAttribute('src','../transparencia.html');
    await expect(page.locator('#transparency-details')).not.toHaveAttribute('open','');
    await page.locator('#transparency-details>summary').click();
    await expect(page.locator('#transparency-details')).toHaveAttribute('open','');
    const frame=page.frameLocator('#transparency-frame');
    await expect(frame.locator('#load-state')).toContainText('Libro consultado',{timeout:20000});
    await expect(frame.locator('#tab-movimientos')).toBeVisible();
    await frame.locator('#tab-movimientos').click();
    await expect(frame.locator('#movimientos')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator('#transparencia')).toContainText('El libro indica el estado del periodo');
    await page.locator('#transparency-details>summary').click();
    await expect(page.locator('#transparency-details')).not.toHaveAttribute('open','');
  });
}
