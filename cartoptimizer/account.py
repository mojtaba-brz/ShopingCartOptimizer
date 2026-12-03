"""An app-owned persistent Jet browser. No cookie/token extraction or order submission."""
import asyncio
from pathlib import Path
from urllib.parse import urlsplit, urlencode
import re
import unicodedata
import time
from .models import ValidationError

HOME = 'https://www.digikalajet.com/'
LOGIN = HOME+'user/login'
CART = HOME+'checkout/cart'
WEB = Path(__file__).parent/'web'
CHANNELS = ('chrome', 'msedge', None)


async def open_context(engine, directory, *, headless=True, channel=None, options=None):
    directory=Path(directory)
    directory.mkdir(parents=True,exist_ok=True,mode=0o700)
    context=await engine.chromium.launch_persistent_context(str(directory),headless=headless,
        timeout=20000,accept_downloads=False,**({'channel':channel} if channel else {}),**(options or {}))
    return context


def connect(directory, report, *, preferred=None, options=None, setup=None, headless=False):
    return asyncio.run(_connect(directory,report,preferred=preferred,options=options,setup=setup,headless=headless))


async def _connect(directory,report,*,preferred,options,setup,headless):
    from playwright.async_api import async_playwright
    inspect=(WEB/'jet-account.js').read_text(encoding='utf-8')
    async with async_playwright() as engine:
        context=None;chosen=None
        for candidate in ([preferred] if preferred in ('chrome','msedge','chromium') else CHANNELS):
            channel=None if candidate=='chromium' else candidate
            try:
                context=await open_context(engine,Path(directory)/(channel or 'chromium'),headless=headless,channel=channel,options=options)
                chosen=channel or 'chromium';break
            except Exception:
                continue
        if context is None:raise ValidationError('مرورگر ورود باز نشد؛ Chrome یا Edge را نصب کنید و دوباره تلاش کنید.')
        closed=asyncio.Event();context.on('close',lambda *_:closed.set())
        last='login_required'
        try:
            page=await context.new_page()
            # The login window is restricted to the official Jet origin.
            async def allowed(route):
                req=route.request;url=urlsplit(req.url)
                if req.is_navigation_request() and req.frame.parent_frame is None and (url.scheme!='https' or url.hostname not in ('www.digikalajet.com','digikalajet.com')):
                    await route.abort()
                else:await route.continue_()
            await context.route('**/*',allowed)
            if setup:await setup(page)
            await page.goto(LOGIN,wait_until='domcontentloaded',timeout=30000)
            for _ in range(1200):
                report(detail='در صفحهٔ رسمی سوپرمارکت دیجی‌کالا وارد شوید؛ پس از ورود پنجره را ببندید.')
                if closed.is_set() or page.is_closed():
                    if last=='login_required':raise ValidationError('ورود کامل نشد؛ دوباره «ورود به سوپرمارکت دیجی‌کالا» را بزنید.')
                    return {'status':'saved','channel':chosen}
                try:last=(await page.evaluate('('+inspect+')()')).get('status','unknown')
                except Exception:
                    if not closed.is_set():last='unknown'
                if last=='signed_in':return {'status':'signed_in','channel':chosen}
                await asyncio.sleep(.5)
            raise ValidationError('زمان ورود تمام شد؛ دوباره «ورود به سوپرمارکت دیجی‌کالا» را بزنید.')
        finally:
            if not closed.is_set():await context.close()


async def read_cart(context,delivery,*,setup=None):
    page=await context.new_page()
    try:
        if setup:await setup(page)
        await page.goto(CART,wait_until='domcontentloaded',timeout=20000)
        account=(WEB/'jet-account.js').read_text(encoding='utf-8')
        checkout=(WEB/'digikala-checkout.js').read_text(encoding='utf-8')
        for _ in range(20):
            info=await page.evaluate('('+account+')()')
            if info.get('status')=='login_required':return {'account_status':'login_required','checkout':None}
            quote=await page.evaluate(checkout)
            if quote and quote.get('page_kind')=='cart' and (quote.get('fields',{}).get('total') is not None or quote.get('cart_items')):
                if not quote.get('cart_items') and quote.get('fields',{}).get('total',{}).get('value')==0:return {'account_status':'saved','checkout':None,'notice':'سبد حساب خالی است.'}
                norm=lambda s:' '.join(str(s).replace('\u200c',' ').replace('ي','ی').replace('ك','ک').split())
                quote['delivery_verified']=bool(info.get('location')) and norm(info['location'])==norm(delivery.get('location'))
                return {'account_status':'saved','checkout':quote}
            await asyncio.sleep(.5)
        return {'account_status':'saved','checkout':None,'notice':'خواندن سبد حساب کامل نشد؛ مبلغ تأیید نشده است.'}
    finally:await page.close()


def _norm(value):
    return ' '.join(unicodedata.normalize('NFKC', str(value)).replace('\u200c',' ').replace('ي','ی').replace('ى','ی').replace('ك','ک').split())


def validate_transfer(payload, delivery):
    if not isinstance(payload, dict) or not isinstance(payload.get('delivery'), dict):
        raise ValidationError('درخواست انتقال معتبر نیست.')
    d = payload['delivery']
    if not delivery or d.get('location') != delivery.get('location') or d.get('shipment_type') != 'on_demand' or delivery.get('shipment_type') != 'on_demand':
        raise ValidationError('نشانی تحویل تغییر کرده است.')
    try:
        coords = tuple(map(float, d['coordinates'].split('|')))
        if coords != tuple(map(float, delivery['coordinates'].split('|'))) or len(coords) != 2 or not (abs(coords[0]) <= 90 and abs(coords[1]) <= 180):
            raise ValueError()
    except (ValueError, KeyError, AttributeError, TypeError):
        raise ValidationError('نشانی تحویل معتبر نیست.')
    items = payload.get('items')
    if not isinstance(items, list) or not 1 <= len(items) <= 100:
        raise ValidationError('تعداد کالاهای انتقال معتبر نیست.')
    seen, clean, total = set(), [], 0
    for row in items:
        if not isinstance(row, dict):
            raise ValidationError('کالای انتقال معتبر نیست.')
        title, name, sid, pid, qty = (row.get(k) for k in ('title','store_name','store_id','product_id','quantity'))
        if not isinstance(title,str) or not 1 <= len(title.strip()) <= 300 or not isinstance(name,str) or not 1 <= len(name.strip()) <= 160 or not isinstance(sid,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}',sid) or not isinstance(pid,str) or pid and not re.fullmatch(r'[A-Za-z0-9_-]{1,200}',pid) or type(qty) is not int or not 1 <= qty <= 750:
            raise ValidationError('شناسه یا تعداد کالا معتبر نیست.')
        key = (sid,_norm(title))
        if key in seen:
            raise ValidationError('کالاهای تکراری باید پیش از انتقال تجمیع شوند.')
        search_query=row.get('search_query',title)
        if not isinstance(search_query,str) or not 1<=len(search_query.strip())<=300:
            raise ValidationError('عبارت جست‌وجو معتبر نیست.')
        seen.add(key);total+=qty
        clean.append(dict(title=title,store_name=name,store_id=sid,product_id=pid,quantity=qty,search_query=search_query))
    if total>750:
        raise ValidationError('تعداد بسته‌ها بیش از حد انتقال است.')
    return clean


async def transfer_cart(context, delivery, items, report, *, setup=None):
    """Serial, compare-before-increment. Never repeat an unacknowledged mutation."""
    page = await context.new_page()
    account = (WEB/'jet-account.js').read_text(encoding='utf-8')
    address = (WEB/'jet-location.js').read_text(encoding='utf-8')
    adapter = (WEB/'jet-cart-transfer.js').read_text(encoding='utf-8')
    checkout = (WEB/'digikala-checkout.js').read_text(encoding='utf-8')
    script = 'x=>('+adapter+')(x.item,x.command,x.expected,('+account+')(),('+address+')("read",{}),x.delivery)'
    results = []
    error = ''
    status = 'saved'
    async def allowed(route):
        req=route.request;u=urlsplit(req.url)
        if req.is_navigation_request() and req.frame.parent_frame is None and (u.scheme!='https' or u.hostname not in ('www.digikalajet.com','digikalajet.com') or u.username or u.password or u.port not in (None,443)):
            await route.abort()
        else:await route.continue_()
    async def read(item,command='read',expected=-1):
        report()
        return await asyncio.wait_for(page.evaluate(script,dict(item=item,command=command,expected=expected,delivery=delivery)),timeout=12)
    async def poll(item,command='read',previous=None,seconds=12):
        end=time.monotonic()+seconds
        last={'state':'waiting'}
        while time.monotonic()<end:
            try:
                last=await read(item,command)
            except InterruptedError:raise
            except Exception:
                await asyncio.sleep(.5);continue
            state=last.get('state')
            if state=='login-required' or command=='preflight' and state=='ready':
                return last
            if command!='preflight' and state not in ('waiting',) and not (state=='quantity' and last.get('quantity')==previous):
                return last
            await asyncio.sleep(.5)
        return {'state':'timeout'} if previous is not None else last
    try:
        await page.route('**/*',allowed)
        if setup:await setup(page)
        report(detail='در حال تأیید نشست حساب و نشانی تحویل…')
        for url in (CART, HOME+'profile', HOME+'user/profile'):
            await page.goto(url,wait_until='domcontentloaded',timeout=20000)
            ready=await poll({},'preflight')
            if ready.get('state') in ('ready','login-required'):break
        if ready.get('state')=='login-required':
            return dict(results=[],requested=len(items),account_status='login_required',error='نشست حساب منقضی شده است؛ دوباره وارد شوید.')
        if ready.get('state')!='ready':
            return dict(results=[],requested=len(items),account_status=status,error='ورود یا نشانی حساب تأیید نشد؛ ابتدا حساب را دوباره متصل کنید.')
        status='signed_in'
        for index,item in enumerate(items):
            report(detail=f"انتقال {index+1} از {len(items)} — {item['title']}")
            count=-1;added=0;pending=False
            row={k:item[k] for k in ('title','store_name','store_id')};row['target']=item['quantity']
            try:
                await page.goto(HOME+'search/shop?'+urlencode({'q':item['title'],'shopId':item['store_id']}),wait_until='domcontentloaded',timeout=20000)
                answer=await poll(item,seconds=15)
                if answer.get('state') in ('waiting','timeout') and item['search_query']!=item['title']:
                    await page.goto(HOME+'search/shop?'+urlencode({'q':item['search_query'],'shopId':item['store_id']}),wait_until='domcontentloaded',timeout=20000)
                    answer=await poll(item,seconds=15)
                if answer.get('state')=='quantity':
                    await asyncio.sleep(.65)
                    repeated=await poll(item,seconds=8)
                    if repeated.get('state')=='quantity' and repeated.get('quantity')!=answer.get('quantity'):
                        answer={'state':'changed','quantity':repeated['quantity']}
                    else:answer=repeated
                state=answer.get('state')
                while state=='quantity':
                    count=answer['quantity']
                    if count>=item['quantity']:
                        state='card-confirmed' if count==item['quantity'] else 'excess-existing'
                        break
                    pending=True
                    answer=await read(item,'add',count)
                    state=answer.get('state')
                    if state!='clicked':
                        pending=False;break
                    answer=await poll(item,previous=count)
                    if answer.get('state')!='quantity' or answer.get('quantity')!=count+1:
                        if answer.get('state')=='login-required':status='login_required'
                        state='uncertain';break
                    count+=1;added+=1;pending=False;state='quantity'
                if state=='login-required':
                    status='login_required';error='نشست حساب منقضی شده است.'
                elif state in ('address-unverified','wrong-origin'):
                    error='نشانی یا صفحهٔ فروشگاه تغییر کرد؛ انتقال متوقف شد.'
                elif pending:
                    state='uncertain';error='نتیجه افزودن نامشخص است؛ سبد را بررسی کنید.'
                elif state in ('waiting','timeout'):
                    state='not-found'
            except InterruptedError:raise
            except Exception:
                state='uncertain' if pending else 'not-found'
                if pending:error='نتیجه افزودن نامشخص است؛ سبد را بررسی کنید.'
            results.append(dict(row,state=state,quantity=count,added=added))
            if error:break
        if not error:
            report(detail='در حال بررسی نهایی سبد حساب…')
            await page.goto(CART,wait_until='domcontentloaded',timeout=20000)
            for _ in range(30):
                report()
                try:
                    data=await asyncio.wait_for(page.evaluate('()=>({account:('+account+')(),address:('+address+')("read",{}),checkout:'+checkout+'})'),timeout=12)
                    if data['account']['status']=='login_required':
                        status='login_required';error='نشست حساب منقضی شد؛ سبد را پس از ورود بررسی کنید.';break
                    a,q=data['address'],data['checkout']
                    if q and q.get('page_kind')=='cart' and q.get('items_complete') and a.get('configured') and not a.get('editing') and tuple(map(float,a['coordinates'].split('|')))==tuple(map(float,delivery['coordinates'].split('|'))):
                        for row in results:
                            if row['state']!='card-confirmed':continue
                            matches=[x for x in q['cart_items'] if _norm(x['title'])==_norm(row['title'])]
                            if any(not x.get('store_id') and not x.get('store_name') for x in matches):continue
                            total=sum(x['quantity'] for x in matches if x.get('store_id')==row['store_id'] or not x.get('store_id') and _norm(x.get('store_name'))==_norm(row['store_name']))
                            if total==row['target']:row['state']='verified'
                        break
                except InterruptedError:raise
                except Exception:pass
                await asyncio.sleep(.5)
    except InterruptedError:raise
    except Exception:
        error='ارتباط با فروشگاه کامل نشد؛ تعداد کالاهای حساب را بررسی کنید.'
    finally:
        await page.close()
    for item in items[len(results):]:
        results.append(dict(title=item['title'],store_name=item['store_name'],store_id=item['store_id'],target=item['quantity'],quantity=-1,added=0,state='not-attempted'))
    return dict(results=results,requested=len(items),account_status=status,error=error)

