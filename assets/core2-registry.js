/* core2-registry.js: module registry and role x module visibility for the single Uno shell.
   UI convenience only. Every RPC and RLS policy still enforces on the server.
   The role list and perm names are checked against the builder's live perm_registry dump (0206v zip, 112 rows) on 30 Nov. Not verified: the owner rule in has_perm, and the admin.html hash ids. No network. */
(function (G) {
  'use strict';
  var ALL = ['owner','admin','store_manager','content_editor','support','cashier','accountant','technician','engineer','sales','hr_staff','stock_keeper'];
  /* groups (Hossam, 1:00): main, web (website and content), store (store control), company (ERP/POS/CRM, incl. system settings), c360 (customer 360) */
  var MODULES = [
    { id:'home',      icon:'i-home',    ar:'الرئيسية',        en:'Home',            group:'main',      href:'core.html#home',            roles:ALL, perm:null },
    { id:'dashboard', icon:'i-chart',   ar:'لوحة القيادة',    en:'Dashboard',       group:'main',      href:'admin.html#dash',            roles:['owner','admin','accountant','content_editor','store_manager','support'], perm:'dashv' },
    { id:'pos',       icon:'i-grid',    ar:'الكاشير',         en:'Till',            group:'company',      href:'pos.html',                   roles:['owner','admin','cashier'], perm:'pos' },
    { id:'pos_back',  icon:'i-chart',   ar:'تقارير نقطة البيع', en:'POS reports',   group:'company',      href:'pos.html',                   roles:['owner','admin'], perm:'pos_report', note:'in the registry only admin holds pos_report' },
    { id:'orders',    icon:'i-doc',     ar:'الطلبات',         en:'Orders',          group:'store',      href:'admin.html#ord',             roles:['owner','admin','store_manager','support'], perm:'orders' },
    { id:'inbox',     icon:'i-send',    ar:'محادثات الدعم',   en:'Support inbox',   group:'c360', href:'admin.html#inbox',           roles:['owner','admin','support'], perm:'chat', note:'staff.html is local only; live inbox is the admin module' },
    { id:'crm',       icon:'i-users',   ar:'العملاء المحتملون وعروض الأسعار', en:'CRM and quotes', group:'company', href:'erp.html', roles:['owner','admin','sales'], perm:'crm.view' },
    { id:'requests',icon:'i-bell',    ar:'طلبات العملاء',   en:'Customer requests', group:'c360', href:'admin.html#req',           roles:['owner','admin','support'], perm:'requests' },
    { id:'accounting',icon:'i-log',     ar:'الحسابات',        en:'Accounting',      group:'company',     href:'erp.html',                   roles:['owner','admin','accountant'], perm:'accounting.view' },
    { id:'receivables',icon:'i-doc',    ar:'الذمم والفواتير', en:'Invoices and receivables', group:'company', href:'erp.html',                roles:['owner','admin'], perm:'receivables.view', note:'accountant has no receivables.view in the registry' },
    { id:'purchasing',icon:'i-db',      ar:'المشتريات',       en:'Purchasing',      group:'company',     href:'erp.html',                   roles:['owner','admin','accountant'], perm:'purchases.view' },
    { id:'inventory', icon:'i-db',      ar:'المخزون',         en:'Inventory',       group:'company',     href:'erp.html',                   roles:['owner','admin','accountant','stock_keeper','sales','engineer','technician'], perm:'inventory.view' },
    { id:'jobs', exists:false,      icon:'i-pulse',   ar:'المهام الفنية',   en:'Jobs',            group:'company',    href:'jobs.html',                  roles:['owner','admin','engineer','technician'], perm:'jobs.view', note:'jobs perms exist; no screen found yet, placeholder name' },
    { id:'hr', exists:false,        icon:'i-users',   ar:'الموارد البشرية', en:'HR',              group:'company',    href:'hr.html',                    roles:['owner','admin','hr_staff'], perm:'hr.manage', aal2:true, note:'prototype only, placeholder name' },
    { id:'c360', exists:false, icon:'i-users', ar:'ملف العميل ٣٦٠', en:'Customer 360', group:'c360', href:'admin.html#c360', roles:['owner','admin','store_manager','support'], perm:'c360.view', note:'PLANNED perm c360.view. customer_360 RPC inside staff.html, gated by has_scope; no page and no perm yet. Customer credentials only as an encrypted, permission-gated, audited vault item, never shown plain.' },
    { id:'content',   icon:'i-edit',    ar:'محتوى الموقع',    en:'Site content',    group:'web',      href:'admin.html#content',         roles:['owner','admin','content_editor'], perm:'content' },
    { id:'store',     icon:'i-grid',    ar:'متجر الموقع',     en:'Web store',       group:'store',      href:'admin.html#prod',            roles:['owner','admin','store_manager'], perm:'store' },
    { id:'users',     icon:'i-users',   ar:'المستخدمون والصلاحيات', en:'Users and roles', group:'system', href:'admin.html#users',        roles:['owner'], perm:'users', aal2:true, note:'perm users is in the owner my_perms list only; not in perm_registry, so owner only' },
    { id:'branches',  icon:'i-db',      ar:'الفروع والمخازن', en:'Branches and warehouses', group:'system', href:'admin.html#cbr',        roles:['owner','admin'], perm:'core', note:'admin.html section cbr, perm core' },
    { id:'control',   icon:'i-sliders', ar:'مركز التحكم',     en:'Control Center',  group:'system',    href:'admin.html#cset',            roles:['owner','admin'], perm:'core', aal2:true },
    { id:'audit',     icon:'i-pulse',   ar:'سجل التدقيق',     en:'Audit log',       group:'system',    href:'admin.html#aud',             roles:['owner','admin'], perm:'audit', aal2:true },
    { id:'developer', exists:false, icon:'i-pulse', ar:'المطور', en:'Developer', group:'dev', href:'dev.html', roles:['owner','admin'], perm:'dev.view', aal2:true, note:'PLANNED perm (not in live perm_registry). Site health, read-only files, site content strings.' },
    { id:'assistant', exists:false, icon:'i-ear', ar:'المساعد', en:'Assistant', group:'assist', href:'assist.html', roles:['owner','admin','store_manager','support'], perm:'assistant.view', note:'HIDDEN in the 2026-12-03 release candidate: the 13 assist_* RPCs and tables are not on production yet, so the screen would error. assist.html and assets ship but stay unlinked until the DB step lands. Built (assist.html): a conversation that adds products and prices to the catalogue and drafts quotes and invoices; every write is confirmed on a card first, and issuing a document is its own step. Writes still re-check the underlying perm server-side (store/inventory for products, sales for quotes, pos_sell for invoices).' },
    { id:'support', exists:false, icon:'i-send', ar:'دعم العملاء المباشر', en:'Support desk', group:'c360', href:'support.html', roles:['owner', 'admin', 'support'], perm:'support.view', note:'PLANNED perm (not in live perm_registry). Chat plus live handoff (ai, waiting, human, closed), takeover, transcripts. Voice later, free tier only.' },
    { id:'archive', exists:false, icon:'i-doc', ar:'الأرشيف', en:'Archive', group:'company', href:'archive.html', roles:['owner', 'admin', 'accountant'], perm:'archive.view', note:'PLANNED perm (not in live perm_registry). Documents with metadata and retention.' },
    { id:'notifications', exists:false, icon:'i-bell', ar:'مركز الإشعارات', en:'Notification center', group:'main', href:'notifications.html', roles:['owner', 'admin', 'store_manager', 'accountant'], perm:'notify.view', note:'PLANNED perm (not in live perm_registry). Low stock, overdue invoices, shift differences.' },
    { id:'reports', exists:false, icon:'i-pulse', ar:'التقارير الجاهزة', en:'Ready reports', group:'company', href:'reports.html', roles:['owner', 'admin', 'accountant'], perm:'report.view', note:'PLANNED perm (not in live perm_registry). PDF/Excel export and daily schedule to the manager.' },
    { id:'service', exists:false, icon:'i-sliders', ar:'الصيانة والضمان', en:'Maintenance and warranty', group:'company', href:'service.html', roles:['owner', 'admin', 'engineer', 'technician'], perm:'service.view', note:'PLANNED perm (not in live perm_registry). Tickets, technicians, spare parts, warranty per customer.' },
    { id:'marketing', exists:false, icon:'i-send', ar:'التسويق', en:'Marketing', group:'company', href:'marketing.html', roles:['owner', 'admin'], perm:'mkt.view', note:'PLANNED perm (not in live perm_registry). Campaigns, coupons, offers. Bot sending OFF, policy DRAFT, paid provider needs the owner OK.' },
    { id:'settings', exists:true, icon:'i-sliders', ar:'النسخ الاحتياطي والإعدادات', en:'Backups and settings', group:'system', href:'settings.html', roles:['owner','admin'], perm:'core', note:'The screen exists (settings.html). perm core is the same gate the backup RPCs enforce (hasPerm(core) || admin), so the nav and the RPCs cannot drift: owner always, admin through core. Restore is a documented file swap with the shop stopped, not a button; verify reads a copy before anyone relies on it.' }
  ];
  var GROUPS = [
    ['main',{ar:'الرئيسية',en:'Home'}],['web',{ar:'الموقع والمحتوى',en:'Website and content'}],['store',{ar:'التحكم في المتجر',en:'Store control'}],
    ['company',{ar:'الشركة: ERP والكاشير وCRM',en:'Company: ERP, POS and CRM'}],['c360',{ar:'العملاء ٣٦٠',en:'Customer 360'}],
    ['assist',{ar:'المساعد',en:'Assistant'}],['dev',{ar:'المطور',en:'Developer'}],['system',{ar:'إعدادات النظام',en:'System settings'}]
  ];
  /* where each role lands after login */
  var HOME = { owner:'home', admin:'home', store_manager:'home', content_editor:'content', support:'inbox', cashier:'pos',
               accountant:'accounting', technician:'jobs', engineer:'jobs', sales:'crm', hr_staff:'hr', stock_keeper:'inventory' };
  var ROLE_LABEL = {
    owner:{ar:'المالك',en:'Owner'}, admin:{ar:'مدير النظام',en:'Admin'}, store_manager:{ar:'مدير الفرع',en:'Branch manager'},
    content_editor:{ar:'محرر المحتوى',en:'Content editor'}, support:{ar:'الدعم',en:'Support'}, cashier:{ar:'الكاشير',en:'Cashier'},
    accountant:{ar:'المحاسب',en:'Accountant'}, technician:{ar:'فني',en:'Technician'}, engineer:{ar:'مهندس',en:'Engineer'},
    sales:{ar:'المبيعات',en:'Sales'}, hr_staff:{ar:'الموارد البشرية',en:'HR'}, stock_keeper:{ar:'أمين المخزن',en:'Stock keeper'}
  };
  /* role: string from the server (role_of()). perms: array from the server (my_perms) or null if not loaded.
     Unknown role -> nothing but home (fail closed). */
  /* role: string from role_of(). perms: array from my_perms, or null when not loaded or failed.
     Fail closed: unknown role -> Home only. perms not an array -> Home only (never widened to role-only).
     Owner is the one exception: live has_perm() returns true for owner and my_perms() gives owner only a partial
     11-item list, so the shell must not use the list for owner (source: perm_defs, 30 Nov).
     opts.planned = true also lists modules whose page does not exist yet (demo page only). */
  function can(m, role, perms, opts) {
    if (m.exists === false && !(opts && opts.planned)) return false;
    if (m.id === 'home') return true;
    if (!role || ALL.indexOf(role) < 0) return false;
    if (m.roles.indexOf(role) < 0) return false;
    if (role === 'owner') return true;
    if (!Array.isArray(perms)) return false;
    if (m.perm && perms.indexOf(m.perm) < 0) return false;
    return !!m.perm;   /* a non-owner module without a perm key is never shown */
  }
  function visibleModules(role, perms, opts) { return MODULES.filter(function (m) { return can(m, role, perms, opts); }); }
  function byId(id) { for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i]; return null; }
  G.UnoCoreRegistry = { ALL: ALL, MODULES: MODULES, GROUPS: GROUPS, HOME: HOME, ROLE_LABEL: ROLE_LABEL, can: can, visibleModules: visibleModules, byId: byId };
  if (typeof module !== 'undefined') module.exports = G.UnoCoreRegistry;
})(typeof window !== 'undefined' ? window : globalThis);
