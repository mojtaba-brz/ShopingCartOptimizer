const assert=require('node:assert/strict'),c=require('../../cartoptimizer/web/comparison.js');
const p=(title,price,extra={})=>({title,regular_price:price,promo_price:null,...extra});
const item={id:'rice',name:'برنج ۱ کیلوگرم',quantity:1};
let rows=[p('برنج ۱ کیلوگرم',1000000),p('برنج ۲ کیلوگرم',1600000)];
let plan=c.plan(item,rows);assert.equal(plan.product.title,'برنج ۲ کیلوگرم');assert.equal(plan.cost,1600000);assert.equal(plan.unit_price,800000);assert.equal(plan.quantity,1);
assert.deepEqual(c.options(item,rows).map(p=>p.unit_price),[800000,1000000]);
assert.equal(c.measure('تخم مرغ بسته ۶ عددی').value,6);assert.deepEqual(c.measure('ماست بسته ۶ عددی 200 گرم'),{unit:'g',value:1200});
assert.deepEqual(c.measure('نوشیدنی ۶×۲۰۰ میلی لیتر'),{unit:'ml',value:1200});
assert.equal(c.plan({id:'e',name:'تخم مرغ',quantity:5},[p('تخم مرغ ۶ عددی',120000)]),null,'Excess pieces require a manual choice');
assert.equal(c.unitPrice(p('برنج ۵۰۰ گرم',1000000,{promo_price:600000})),1200000);
assert.equal(c.unitPrice(p('برنج ۵۰۰ گرم',1000000,{promo_price:600000}),true),2000000);
assert.equal(c.unitPrice(p('برنج ۵۰۰ گرم',1000000,{regular_verified:false}),true),null);
rows=[p('برنج ۱ کیلوگرم',1000000,{store_name:'الف',store_id:'a'}),p('برنج ۱ کیلوگرم',1000000,{store_name:'ب',store_id:'b'})];assert.equal(c.options(item,rows).length,2);
assert.notEqual(c.options(item,rows)[0].key,c.options(item,rows)[1].key);
assert.equal(c.plan(item,[p('برنج ۱ لیتر',10000)]).unit,'ml');
assert.equal(c.plan(item,[p('برنج ۶ عددی 200 گرم',10000)]).quantity,1);
assert.equal(c.plan(item,[p('برنج ۱ کیلوگرم',1000000)],'',false,2).cost,2000000);
rows=Array.from({length:20},(_,i)=>p('برنج '+(i+1)+' کیلوگرم',2000000+i*10000));assert.equal(c.options({name:'برنج',quantity:1},rows)[0].title,'برنج 20 کیلوگرم');
assert.equal(c.plan({...item,name:'برنج ۱۰۰ کیلوگرم'},[p('برنج ۱ کیلوگرم',100),p('برنج ۱۰ کیلوگرم',10000)]).quantity,10);
assert.deepEqual(c.measure('شیر ۹۴۵ سی سی'),{unit:'ml',value:945});
assert.equal(c.query('شیر 945 cc'),'شیر');
console.log('Normalized kg/litre/item ordering, larger-package preference, merchant identity and size guards passed');
// A cheap retail pack must not multiply the user's requested consumer pieces.
for(const name of ['دستمال کاغذی','دستمال کاغذی 200 برگ']){
 const request={id:'tissue',name,quantity:3},offers=[p('دستمال کاغذی 200 برگ بسته 10 عددی',1000),p('دستمال کاغذی 200 برگ',200),p('دستمال کاغذی 200 برگ بسته 3 عددی',500)];
 const chosen=c.plan(request,offers);assert.match(chosen.product.title,/3 عددی/);assert.equal(chosen.quantity,1);assert.equal(chosen.consumer_total,3);
 assert.equal(c.plan({...request,quantity:2},[offers[0]]),null);
 const manual=c.plan(request,offers,c.key(offers[0]));assert.equal(manual.consumer_total,10);assert.equal(manual.quantity,1);
}
let tuna=c.plan({id:'tuna',name:'تن ماهی',quantity:3},[p('تن ماهی 180 گرم بسته 10 عددی',1000),p('تن ماهی 180 گرم بسته 3 عددی',500)]);assert.equal(tuna.quantity,1);assert.equal(tuna.total,540);
assert.equal(c.plan({id:'tuna',name:'تن ماهی',quantity:3},[p('تن ماهی 180 گرم بسته 2 عددی',200)]),null,'No silent rounding to four cans');
assert.equal(c.plan({id:'t',name:'دستمال کاغذی 3 جعبه',quantity:1},[p('دستمال کاغذی 200 برگ',200)]).quantity,3);

 // Guided purchasing: observed retailer origin and store identity only.
 assert.deepEqual(c.purchaseLink({url:'https://www.digikalajet.com/search/shop?shopId=42&token=private#fragment',store_id:'42'}),{url:'https://www.digikalajet.com/search/shop?shopId=42',label:'باز کردن فروشگاه'});
 assert.deepEqual(c.purchaseLink({url:'https://www.digikala.com/product/dkp-123/example/?source=tracking#private'}),{url:'https://www.digikala.com/product/dkp-123/example/',label:'باز کردن صفحه کالا'});
 for(const url of ['http://www.digikalajet.com/search/shop?shopId=42','https://www.digikalajet.ir/search/shop?shopId=42','https://www.digikalajet.com.evil.example/search/shop?shopId=42','https://user@www.digikalajet.com/search/shop?shopId=42','https://www.digikalajet.com:444/search/shop?shopId=42','https://www.digikalajet.com/search/shop?shopId=43','https://www.digikalajet.com/search/shop?shopId=42&shopId=43','https://www.digikalajet.com/checkout?shopId=42','https://www.digikala.com/product/dkp-123%2Fcheckout','https://www.digikala.com/user/product/dkp-123'])assert.equal(c.purchaseLink({url,store_id:'42'}),null,url);
 assert.equal(c.purchaseLink({store_id:'42'}),null);

const request={id:'milk',name:'شیر کم چرب',quantity:1},exactMilk=p('شیر کم چرب ۱ لیتر',10000),otherMilk=p('شیر پر چرب ۱ لیتر',5000),related=p('دوغ ۱ لیتر',1000);
assert.equal(c.options(request,[exactMilk,otherMilk,related],'all').length,3);
assert.equal(c.options(request,[exactMilk,otherMilk,related]).length,1);
assert.equal(c.plan(request,[exactMilk,otherMilk]).product.title,exactMilk.title);
assert.equal(c.plan(request,[exactMilk,{...otherMilk,name_approved:true}]).product.title,otherMilk.title);
assert.equal(c.options(request,[{...otherMilk,name_approved:true,has_stock:false}],'all').length,0);

const oil={id:'oil',name:'روغن',quantity:1},litre=p('روغن مایع ۱ لیتر',1000000),weight=p('روغن سرخ کردنی بهار ۹۲۰ گرم',800000),unknownOil=p('روغن بهار',1000),dual=p('روغن مایع ۹۲۰ گرم ۱ لیتر',900000),solid=p('روغن جامد ۱ کیلوگرم',100000);
const oils=c.options(oil,[litre,weight,unknownOil,dual,solid]);assert.equal(oils.find(x=>x.title===weight.title).size.value,920);assert.equal(oils.find(x=>x.title===litre.title).size.value,1000);assert.equal(oils.find(x=>x.title===litre.title).size.approximate,undefined);assert.equal(oils.find(x=>x.title===litre.title).size.assumed,undefined);assert.equal(oils.find(x=>x.title===dual.title).size.assumed,undefined);assert.equal(oils.find(x=>x.title===unknownOil.title).size.unit,'unknown');assert.equal(oils.find(x=>x.title===solid.title).size.unit,'ml');assert.equal(oils.find(x=>x.title===solid.title).size.value,1000);assert.equal(c.plan(oil,[litre,weight,unknownOil,dual]).product.title,weight.title);assert.equal(c.plan({...oil,name:'روغن ۱ لیتر'},[weight]).quantity,2);assert.equal(c.plan({...oil,name:'روغن ۹۲۰ گرم'},[litre]).quantity,1);
assert.equal(c.massSize('شیر ۱ لیتر').value,1000);assert.equal(c.massSize('عسل ۵۰۰ میلی لیتر').value,710);assert.equal(c.massSize('آبمیوه ۱ لیتر').value,1050);assert.equal(c.massSize('مایع ظرفشویی ۲ لیتر').value,2000);assert.equal(c.massSize('مایع ظرفشویی ۲ لیتر').density_source,'assumed');assert.equal(c.massSize('برنج ۱ کیلوگرم').assumed,undefined);
assert.equal(c.plan({id:'rice',name:'برنج ۱ کیلوگرم',quantity:1},[p('برنج ۱ لیتر',1)]).total,1000);
assert.equal(c.plan({id:'d',name:'مایع ظرفشویی ۱ لیتر',quantity:1},[p('مایع ظرفشویی ۵۰۰ گرم',1)]).quantity,2);

const volumeOffers=[litre,p('روغن مایع ۲ لیتر',2100000),weight,unknownOil,dual];
const volumeOptions=c.options(oil,volumeOffers);
assert.equal(c.group(oil,volumeOptions),'ml');
assert.equal(volumeOptions.find(x=>x.title===weight.title).size.value,920);
assert.equal(volumeOptions.find(x=>x.title===weight.title).size.approximate,true);assert.equal(volumeOptions.find(x=>x.title===weight.title).size.assumed,undefined);
assert.equal(volumeOptions.find(x=>x.title===litre.title).size.assumed,undefined);
assert.equal(volumeOptions.find(x=>x.title===dual.title).size.assumed,undefined);
assert.equal(volumeOptions.find(x=>x.title===unknownOil.title).size.unit,'unknown');
assert.equal(c.plan(oil,volumeOffers).product.title,weight.title);
assert.equal(c.unitPrice(volumeOptions.find(x=>x.title===weight.title)),800000*1000/920);
assert.equal(c.group(oil,c.options(oil,[weight,litre,litre])),'ml','Liquid oil is always litre-first');
const requestedWeight=c.plan({...oil,name:'روغن ۱۸۴۰ گرم'},volumeOffers);
assert.equal(requestedWeight.unit,'ml');assert.equal(requestedWeight.target,1840);assert.equal(requestedWeight.quantity,2);
const dish={id:'dish',name:'مایع ظرفشویی',quantity:1};
const dishOptions=c.options(dish,[p('مایع ظرفشویی ۱ لیتر',100),p('مایع ظرفشویی ۲ لیتر',200),p('مایع ظرفشویی ۵۰۰ گرم',40)]);
assert.equal(dishOptions[0].size.unit,'ml');assert.equal(dishOptions[0].size.density_source,'assumed');assert.equal(dishOptions[0].size.value,500);
console.log('Majority basis, reverse density, dual labels, missing sizes, duplicates and converted demand passed');

const converted=c.massSize('روغن مایع ۱ لیتر'),fallback=c.massSize('مایع ظرفشویی ۱ لیتر'),direct=c.massSize('برنج ۱ کیلوگرم'),water=c.massSize('آب معدنی ۱ لیتر');
assert.equal(converted.density,1);assert.equal(c.conversionLabel(converted),'تبدیل شده');
assert.equal(fallback.density,1);assert.equal(fallback.assumed,true);assert.equal(c.conversionLabel(fallback),'تبدیل شده');
assert.equal(water.density,1);assert.equal(water.density_source,'category');assert.equal(c.conversionLabel(water),'تبدیل شده');
assert.equal(c.conversionLabel(direct),'');assert.equal(c.conversionLabel(volumeOptions.find(x=>x.title===dual.title).size),'');
assert.equal(c.conversionLabel(volumeOptions.find(x=>x.title===weight.title).size),'تبدیل شده');
assert.equal(c.conversionLabel(dishOptions[0].size),'تبدیل شده');
assert.equal(c.conversionLabel(direct,converted),'تبدیل شده');assert.equal(c.conversionLabel(converted,fallback),'تبدیل شده');
console.log('Density provenance labels: category, unity fallback, direct measurement and mixed packages passed');

const allWeight=c.options(oil,[weight,p('روغن مایع ۲ کیلوگرم',2100000)]);
assert.equal(c.group(oil,allWeight),'ml');assert.ok(allWeight.every(x=>x.size.unit==='ml'&&c.conversionLabel(x.size)==='تبدیل شده'));
const solidOnly=c.options(oil,[solid,p('روغن نیمه جامد ۲ کیلوگرم',200000)]);
assert.equal(c.group(oil,solidOnly),'g');assert.equal(c.group({...oil,name:'روغن جامد'},c.options({...oil,name:'روغن جامد'},[solid])),'g');
const milk={id:'milk',name:'شیر',quantity:1};
const milks=c.options(milk,[p('شیر کم چرب ۹۰۰ گرم',900),p('شیر پرچرب ۱ کیلوگرم',1000),p('شیر کاکائو ۱ لیتر',1100)]);
assert.equal(c.group(milk,milks),'ml');assert.equal(milks.find(x=>x.title.includes('۹۰۰')).size.value,900);assert.equal(c.conversionLabel(milks.find(x=>x.title.includes('۹۰۰')).size),'تبدیل شده');
assert.equal(c.group(milk,c.options(milk,[p('شیر خشک ۵۰۰ گرم',100)])),'g');
assert.equal(c.productForm('شیر آب ۱ کیلوگرم'),null);assert.equal(c.productForm('روغن موتور ۱ کیلوگرم'),null);
assert.equal(c.density('روغن جامد ۱ کیلوگرم').factor,1);assert.equal(c.density('عسل ۱ لیتر').factor,1.42);
assert.equal(c.group(dish,c.options(dish,[p('مایع ظرفشویی ۵۰۰ گرم',40),p('مایع ظرفشویی ۱ لیتر',100),p('مایع ظرفشویی ۱ لیتر',100)])),'g');
console.log('Liquid oil and milk litre-first, solid forms, nonfood exclusions and unchanged majority logic passed');

for(const name of ['شیر','روغن','روغن جامد','شیر خشک']){
 const req={id:'unsized',name,quantity:1},offers=[p(name,100),p(name,200,{store_id:'b'})];
 assert.equal(c.group(req,c.options(req,offers)),'count');
 assert.equal(c.plan(req,offers).cost,100);
 assert.equal(c.plan({...req,name:name+' ۱ کیلوگرم'},offers),null);
}
assert.equal(c.options(milk,[p('شیر ۱ لیتر',100),p('شیر',50)]).find(x=>x.title==='شیر').size.unit,'unknown');
assert.equal(c.group(milk,c.options(milk,[p('شیر ۹۰۰ گرم',100)])),'ml');
console.log('Unsized liquid/solid catalogue fallback and explicit amount guards passed');

const malformed=p('روغن سرخ کردنی غنچه 2700 لیتر',2700000),normalOil=p('روغن سرخ کردنی ۳ لیتر',2400000);
const normalizedOil=c.options(oil,[malformed,normalOil]).find(x=>x.title===malformed.title);
assert.equal(normalizedOil.size.value,2700);assert.equal(normalizedOil.size.unit,'ml');assert.equal(normalizedOil.unit_price,1000000);assert.equal(c.conversionLabel(normalizedOil.size),'تبدیل شده');
assert.equal(c.plan(oil,[malformed,normalOil]).product.title,normalOil.title,'Bad prefix must not create a false bargain');
for(const [title,unit,value] of [
 ['شیر ۹۰۰ کیلوگرم','g',900],['ماست ۷۵۰ کیلوگرم','g',750],['برنج 5000 کیلوگرم','g',5000],['مایع ظرفشویی ۲٬۷۰۰ لیتر','ml',2700],['آب معدنی 1,500 لیتر','ml',1500],['روغن ۶×۲۷۰۰ لیتر','ml',16200],['روغن ۶×۲ لیتر','ml',12000],['روغن ۲۰ لیتر','ml',20000],['برنج ۵۰ کیلوگرم','g',50000],['روغن بشکه ۱۰۰۰ لیتر','ml',1000000],['برنج فله ۱۰۰۰ کیلوگرم','g',1000000],['روغن ۲.۷ لیتر','ml',2700],['روغن ۲۷۰۰ میلی لیتر','ml',2700]
]){const size=c.measure(title);assert.equal(size.unit,unit,title);assert.equal(size.value,value,title);}
assert.equal(c.measure('روغن ۶۰۰۰۰ لیتر').unit,'unknown');
assert.equal(c.requestedSize({name:'روغن ۲۷۰۰ لیتر'}).value,2700000,'Never rewrite user-entered quantity');
const correctedMilk=c.options(milk,[p('شیر ۹۰۰ کیلوگرم',900)])[0];assert.equal(correctedMilk.size.value,900);assert.equal(correctedMilk.size.unit,'ml');assert.equal(c.conversionLabel(correctedMilk.size),'تبدیل شده');
assert.equal(c.conversionLabel(c.measure('روغن ۶×۲ لیتر')),'');
assert.equal(c.plan({...oil,name:'روغن ۵ لیتر'},[malformed]).quantity,2);
console.log('Retail prefix repair, ranking, explicit requests, multipacks and bulk guards passed');

const eggRequest={id:'egg',name:'تخم مرغ',quantity:1};
const eggOffers=[p('تخم مرغ ۶ عددی',600),p('تخم مرغ شانسی',1,{name_approved:true})];
assert.equal(c.options(eggRequest,eggOffers).length,1);
assert.equal(c.options(eggRequest,eggOffers,'all').length,2);
const sodaRequest={id:'cola',name:'کوکاکولا زیرو',quantity:1};
const sodaOffers=[p('نوشابه کوکا کولا بدون قند ۱ لیتر',100),p('Coca-Cola Zero Sugar 500 ml',80),p('کوکاکولا معمولی ۲ لیتر',1)];
assert.equal(c.options(sodaRequest,sodaOffers).length,2);
assert.equal(c.plan(sodaRequest,sodaOffers).product.title,sodaOffers[0].title);
