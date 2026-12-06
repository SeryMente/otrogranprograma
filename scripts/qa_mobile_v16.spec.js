const { test, expect } = require("@playwright/test");
const URL="http://127.0.0.1:4173/";
const sizes=[[240,320],[320,568],[360,800],[390,844],[412,915],[430,932],[540,960]];
for(const [width,height] of sizes){
  test("mobile "+width+"x"+height+" — no overflow / hero composition",async({page})=>{
    await page.setViewportSize({width,height}); await page.goto(URL,{waitUntil:"domcontentloaded"});
    await expect(page.locator("#ogp-title")).toHaveText("Otro Gran Programa");
    await page.screenshot({path:"test-results/mobile-"+width+"x"+height+".png",fullPage:false});
    const m=await page.evaluate(()=>{const d=document.documentElement,t=document.querySelector("#ogp-title"),a=document.querySelector(".ogp-author-portrait"),cs=getComputedStyle(t),r=t.getBoundingClientRect(),ar=a.getBoundingClientRect();return {overflow:d.scrollWidth-d.clientWidth,titleOverflow:t.scrollWidth-t.clientWidth,ws:cs.whiteSpace,wrap:cs.textWrapStyle,lines:Math.round(r.height/parseFloat(cs.lineHeight)),ratio:ar.width/ar.height};});
    expect(m.overflow).toBeLessThanOrEqual(1); expect(m.titleOverflow).toBeLessThanOrEqual(1); expect(m.ratio).toBeCloseTo(720/900,2);
    await expect(page.locator('.ogp-author-portrait img')).toHaveAttribute('width','720'); await expect(page.locator('.ogp-author-portrait img')).toHaveAttribute('height','900');
    // Current published composition: balanced two-line title at all seven viewports.
    expect(m.ws).toBe("normal"); expect(m.wrap).toBe("balance"); expect(m.lines).toBe(2);
  });
}
test("mobile nav collapse + fullscreen focus",async({page})=>{
  await page.setViewportSize({width:390,height:844}); await page.goto(URL,{waitUntil:"domcontentloaded"});
  const trigger=page.locator("#mobile-nav-trigger"); await expect(trigger).toBeHidden(); await page.evaluate(()=>scrollTo(0,40)); await expect(trigger).toBeVisible(); await expect(page.locator(".topbar")).toHaveClass(/is-collapsed/); await trigger.click();
  const overlay=page.locator("#mobile-nav-overlay"); await expect(overlay).toBeVisible(); await expect(overlay.locator("a")).toHaveCount(5); expect(await overlay.locator("a").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href")))).toEqual(["#proyectos","#cuentas","comunicacion/","blog/","#autor"]); await expect(overlay.locator('a[href="blog/"]')).toHaveCount(1); await expect(overlay.locator(".mobile-nav-close")).toBeVisible(); await expect(page.locator("body")).toHaveClass(/mobile-nav-lock/); await expect(page.locator(".mobile-nav-close")).toBeFocused(); await page.locator(".mobile-nav-close").click(); await expect(overlay).toBeHidden(); await expect(trigger).toBeFocused();
});
test("mobile rail uses canonical variable segment counts",async({page})=>{
  await page.setViewportSize({width:390,height:844}); await page.goto(URL,{waitUntil:"domcontentloaded"}); await page.locator("#relato-sonoro").evaluate(el=>el.scrollIntoView({block:"center"})); await expect(page.locator(".story-micro-rail")).toBeVisible(); await expect(page.locator(".story-micro-rail")).toHaveCSS("opacity","1"); await expect(page.locator(".story-micro-phase")).toHaveCount(5); await expect(page.locator(".story-micro-segment")).toHaveCount(49);
  const counts=await page.locator(".story-micro-phase").evaluateAll(nodes=>nodes.map(n=>n.querySelectorAll(".story-micro-segment").length)); expect(counts).toEqual([6,8,9,7,19]); expect(await page.locator(".story-micro-rail").evaluate(el=>getComputedStyle(el).position)).toBe("fixed");
});
test("desktop remains desktop",async({page})=>{
  await page.setViewportSize({width:1280,height:900}); await page.goto(URL,{waitUntil:"domcontentloaded"}); await expect(page.locator("#mobile-nav-trigger")).toBeHidden(); await expect(page.locator(".guide")).toBeVisible(); const g=await page.locator(".story-stop").first().evaluate(el=>getComputedStyle(el).gridTemplateColumns); expect(g.split(" ").length).toBe(3);
});
test("audio is configured for immediate audible best-effort",async({page})=>{
  await page.setViewportSize({width:390,height:844}); await page.goto(URL,{waitUntil:"domcontentloaded"}); await page.locator(".story-audio").waitFor({state:"attached"}); const m=await page.evaluate(()=>{const a=document.querySelector(".story-audio");return {autoplay:a.autoplay,preload:a.preload,muted:a.muted,src:!!a.src};}); expect(m.autoplay).toBe(true); expect(m.preload).toBe("auto"); expect(m.muted).toBe(false); expect(m.src).toBe(true); await page.screenshot({path:"test-results/mobile-390.png"});
});


test("content after sound experience remains visible without Glosa",async({page})=>{
  await page.setViewportSize({width:390,height:844}); await page.goto(URL,{waitUntil:"domcontentloaded"});
  await expect(page.locator("#comind")).toBeAttached(); await expect(page.locator("#cuentas")).toBeAttached();
  await expect(page.locator(".ogp-hero-dek")).toHaveText("una iniciativa para revolucionar la manera en la que aliviaremos la disfunción familiar para nuestros hijos y sus hijos también.");
  await expect(page.locator("#relato-sonoro .story-player")).toHaveCount(0);
  await expect(page.locator(".story-context")).toHaveCount(0); await expect(page.locator(".story-label")).toHaveCount(0);
  const storyText=await page.locator("#relato-sonoro").textContent(); expect(storyText).not.toContain("Relato"); expect(storyText).not.toContain("Fase"); expect(storyText).not.toContain("CONTEXTO");
  await page.locator("#comind").scrollIntoViewIfNeeded(); await page.waitForTimeout(140); await expect(page.locator("#comind")).toHaveCSS("opacity","1");
  await page.locator("#cuentas").scrollIntoViewIfNeeded(); await page.waitForTimeout(140); await expect(page.locator("#cuentas")).toHaveCSS("opacity","1");
  await expect(page.locator("footer")).toHaveCount(0);
});

test("mobile roadmap exposes play-pause and intense-scroll return affordance",async({page})=>{
  await page.setViewportSize({width:390,height:844}); await page.goto(URL,{waitUntil:"domcontentloaded"});
  await page.locator("#relato-sonoro").scrollIntoViewIfNeeded();
  await expect(page.locator(".story-micro-play")).toHaveCount(1); await expect(page.locator(".story-return-overlay")).toHaveCount(1);
  await page.evaluate(()=>{const m=document.querySelector("#relato-sonoro"),a=m.querySelector(".story-audio");m.classList.add("is-in-story");a.dispatchEvent(new Event("play"));window.scrollTo(0,260);});
  await page.waitForTimeout(80); await expect(page.locator(".story-return-overlay")).toBeVisible();
});