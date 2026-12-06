const {test,expect}=require('@playwright/test');
const api='**/rest/v1/ogp_communication_comments**';
test('anonymous draft, retry and response rendering',async({page})=>{
  let posts=[];let fail=true;
  await page.route(api,async route=>{
    const req=route.request();
    if(req.method()==='POST'){
      posts.push(req.postDataJSON());
      if(fail){fail=false;return route.abort('failed');}
      return route.fulfill({status:201,body:''});
    }
    return route.fulfill({json:[{id:'test',display_name:'QA',body:'<img src=x onerror=alert(1)>',reply:'<script>QA</script>',created_at:'2026-12-06T00:00:00Z'}]});
  });
  await page.goto('http://127.0.0.1:4173/comunicacion/');
  await expect(page.locator('#comment-submit')).toBeEnabled();
  await expect(page.locator('.comment-reply')).toContainText('<script>QA</script>');
  await expect(page.locator('#comment-list img,#comment-list script')).toHaveCount(0);
  await page.locator('#comment-body').fill('Prueba técnica de interfaz');
  await page.locator('#comment-submit').click();
  await expect(page.locator('#comment-status')).toContainText('No se confirmó');
  await expect(page.locator('#comment-body')).toHaveValue('Prueba técnica de interfaz');
  await page.locator('#comment-submit').click();
  await expect(page.locator('#comment-status')).toContainText('Comentario recibido');
  expect(posts).toHaveLength(2);expect(posts[0].submission_id).toBe(posts[1].submission_id);
  await expect(page.locator('#comment-body')).toHaveValue('');
});
