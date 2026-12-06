const {test,expect,devices}=require('@playwright/test');
const sizes=[[240,320],[320,568],[360,800],[375,667],[390,844],[393,852],[412,915],[430,932],[568,320],[844,390],[768,1024],[1024,768],[1280,900],[1920,1080]];
const url='http://127.0.0.1:4173/';
async function settle(page){
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3500))]));
}
for(const [width,height] of sizes){
  test('communication '+width+'x'+height,async({browser,browserName})=>{
    const device=width<=480&&height>width?(browserName==='webkit'?devices['iPhone 13']:browserName==='chromium'?devices['Pixel 7']:{}):{};
    const {defaultBrowserType,...options}=device;
    const ctx=await browser.newContext({...options,viewport:{width,height},serviceWorkers:'block'});
    try{
      const page=await ctx.newPage();
      await page.goto(url,{waitUntil:'domcontentloaded'});await settle(page);
      const home=await page.evaluate(()=>({sheet:document.querySelector('.sheet').getBoundingClientRect().width,hero:document.querySelector('.ogp-hero').getBoundingClientRect().width,portrait:document.querySelector('.ogp-author-portrait').getBoundingClientRect().width,portraitHeight:document.querySelector('.ogp-author-portrait').getBoundingClientRect().height,card:document.querySelector('.ogp-author-card').getBoundingClientRect().width}));
      await page.goto(url+'comunicacion/',{waitUntil:'domcontentloaded'});await settle(page);
      const m=await page.evaluate(()=>{
        const w=document.documentElement.clientWidth;
        const selectors='.communication-header,.ogp-author-card,.ogp-author-portrait,.ogp-author-body,.ogp-author-body h2,.ogp-author-meta,.ogp-author-contacts a,.communication,.communication h1,.communication summary,.communication .feedback-button';
        const nodes=[...document.querySelectorAll(selectors)].filter(e=>e.getClientRects().length);
        const overflow=nodes.filter(e=>{const r=e.getBoundingClientRect();return r.left< -1||r.right>w+1||e.scrollWidth>e.clientWidth+2}).map(e=>e.className||e.tagName);
        const tap=[...document.querySelectorAll('.faq-block summary,.feedback-button')].map(e=>e.getBoundingClientRect().height);
        return {sheet:document.querySelector('.sheet').getBoundingClientRect().width,hero:document.querySelector('.ogp-hero').getBoundingClientRect().width,portrait:document.querySelector('.ogp-author-portrait').getBoundingClientRect().width,portraitHeight:document.querySelector('.ogp-author-portrait').getBoundingClientRect().height,card:document.querySelector('.ogp-author-card').getBoundingClientRect().width,scroll:document.documentElement.scrollWidth-w,overflow,minTap:Math.min(...tap)};
      });
      expect(Math.abs(m.sheet-home.sheet),'editorial width').toBeLessThanOrEqual(2);
      expect(Math.abs(m.hero-home.hero),'header width').toBeLessThanOrEqual(2);
      expect(Math.abs(m.portrait-Math.min(home.portrait,m.card)),`portrait width versus original (bounded by available space): home=${home.portrait}, card=${m.card}, actual=${m.portrait}`).toBeLessThanOrEqual(2);
      expect(Math.abs(m.portraitHeight-m.portrait*1.25),'portrait aspect ratio 4:5').toBeLessThanOrEqual(2);
      await expect(page.locator('.ogp-author-portrait img')).toHaveAttribute('width','720');
      await expect(page.locator('.ogp-author-portrait img')).toHaveAttribute('height','900');
      expect(m.scroll,'page horizontal overflow').toBeLessThanOrEqual(1);
      expect(m.overflow,'visible elements clipped or out of viewport').toEqual([]);
      expect(m.minTap).toBeGreaterThanOrEqual(43.9);
      await expect(page.locator('h1')).toHaveText('La normalidad de lo atípico');
      const q=page.locator('.faq-block details').nth(1);
      await expect(page.locator('.faq-block details')).toHaveCount(7);
      await q.locator('summary').click();
      await expect(q).toHaveAttribute('open','');
      await q.locator('summary').click();
      await expect(q).not.toHaveAttribute('open','');
    }finally{await ctx.close()}
  });
}
