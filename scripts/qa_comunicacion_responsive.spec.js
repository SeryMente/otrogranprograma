const {test,expect,devices}=require('@playwright/test');
const sizes=[[240,320],[320,568],[360,800],[375,667],[390,844],[393,852],[412,915],[430,932],[568,320],[844,390],[768,1024],[1024,768],[1280,900],[1920,1080]];
const url='http://127.0.0.1:4173/';
async function settle(page){
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3500))]));
}
async function expectCleanPortrait(page){
  const portrait=await page.locator('.ogp-author-portrait').evaluate(figure=>{
    const img=figure.querySelector('img');
    const styles=[getComputedStyle(figure),getComputedStyle(img)];
    const reference=document.createElement('span');
    reference.style.filter='contrast(1.03) saturate(0.94) brightness(0.985) drop-shadow(0 6px 16px rgba(23,36,59,.18))';
    figure.appendChild(reference);
    const expectedFilter=getComputedStyle(reference).filter;
    reference.remove();
    return {
      expectedFilter,
      fit:getComputedStyle(img).objectFit,
      position:getComputedStyle(img).objectPosition,
      frame:[figure.getBoundingClientRect().width,figure.getBoundingClientRect().height],
      image:[img.getBoundingClientRect().width,img.getBoundingClientRect().height],
      transform:getComputedStyle(img).transform,
      overflow:styles[0].overflow,
      mask:styles.map(s=>s.getPropertyValue('mask-image')||s.getPropertyValue('-webkit-mask-image')),
      filter:styles.map(s=>s.filter),
      shadow:styles.map(s=>s.boxShadow),
      border:styles.map(s=>[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth]),
      radius:styles.map(s=>s.borderTopLeftRadius),
      pseudo:['::before','::after'].map(p=>getComputedStyle(figure,p).display),
      source:img.getAttribute('src')
    };
  });
  expect(portrait.mask).toEqual(['none','none']);
  expect(portrait.expectedFilter).toMatch(/^contrast\(.*saturate\(.*brightness\(.*drop-shadow\(/);
  expect(portrait.filter).toEqual(['none',portrait.expectedFilter]);
  expect(portrait.fit).toBe('cover');
  expect(portrait.position).toBe('56% 43%');
  expect(Math.abs(portrait.frame[1]-portrait.frame[0]*1.25)).toBeLessThanOrEqual(2);
  expect(Math.abs(portrait.image[0]-portrait.frame[0])).toBeLessThanOrEqual(2);
  expect(Math.abs(portrait.image[1]-portrait.frame[1])).toBeLessThanOrEqual(2);
  expect(portrait.transform).toBe('none');
  expect(portrait.overflow).toBe('visible');
  expect(portrait.shadow).toEqual(['none','none']);
  expect(portrait.border).toEqual([['0px','0px','0px','0px'],['0px','0px','0px','0px']]);
  expect(portrait.radius).toEqual(['0px','0px']);
  expect(portrait.pseudo).toEqual(['none','none']);
  expect(portrait.source).toBe('https://i.ibb.co/ccwwVstc/481297598-1179907997182490-511906674960971516-n.jpg');
}
for(const [width,height] of sizes){
  test('communication '+width+'x'+height,async({browser,browserName})=>{
    const device=width<=480&&height>width?(browserName==='webkit'?devices['iPhone 13']:browserName==='chromium'?devices['Pixel 7']:{}):{};
    const {defaultBrowserType,...options}=device;
    const ctx=await browser.newContext({...options,viewport:{width,height},serviceWorkers:'block'});
    try{
      const page=await ctx.newPage();
      await page.goto(url,{waitUntil:'domcontentloaded'});await settle(page);
      await expectCleanPortrait(page);
      const home=await page.evaluate(()=>({sheet:document.querySelector('.sheet').getBoundingClientRect().width,hero:document.querySelector('.ogp-hero').getBoundingClientRect().width,portrait:document.querySelector('.ogp-author-portrait').getBoundingClientRect().width,portraitHeight:document.querySelector('.ogp-author-portrait').getBoundingClientRect().height,card:document.querySelector('.ogp-author-card').getBoundingClientRect().width}));
      await page.goto(url+'comunicacion/',{waitUntil:'domcontentloaded'});await settle(page);
      await expectCleanPortrait(page);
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
