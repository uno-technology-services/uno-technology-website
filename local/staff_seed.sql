-- Staff app seed: permissions plus demo data (is_demo=1, every row shown as "بيانات تجريبية" in the UI).
-- Idempotent (INSERT OR IGNORE on fixed ids). Demo times are relative to the first run.
-- New permission keys (local, not upstream): jobs.view_all, chats.reply. Upstream keys reused: jobs.assign,
-- jobs.approve, hr.self, hr.manage. 'core' (admin) passes every check.
INSERT OR IGNORE INTO perm_registry(role,perm) VALUES
 ('manager','jobs.assign'),('manager','jobs.approve'),('manager','jobs.view_all'),('manager','hr.self'),('manager','hr.manage'),('manager','chats.reply'),
 ('cashier','hr.self'),
 ('technician','hr.self'),('technician','chats.reply');
INSERT OR IGNORE INTO staff_jobs(id,job_no,title,details,site_address,contact_phone,partner_name,priority,status,assigned_to,created_by,scheduled_at,is_demo,client_ref) VALUES
 ('sj-demo-1','JOB-D0001','تركيب راك','تركيب راك 9 يونت وترتيب الكابلات','عنوان تجريبي 1','01000000001','عميل تجريبي 1','high','assigned','u-tech','u-manager',strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','+9 hours'),1,'demo-1'),
 ('sj-demo-2','JOB-D0002','صيانة طابعة','طابعة إيصالات لا تطبع','عنوان تجريبي 2','01000000002','عميل تجريبي 5','normal','assigned','u-tech','u-manager',strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','+23 hours','+30 minutes'),1,'demo-2'),
 ('sj-demo-3','JOB-D0003','كاميرا خارجية','تركيب كاميرا مراقبة خارجية','عنوان تجريبي 3','01000000003','عميل تجريبي 2','urgent','new',NULL,'u-manager',strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','+1 day','+11 hours'),1,'demo-3'),
 ('sj-demo-4','JOB-D0004','مراجعة شبكة','فحص الشبكة والواي فاي','عنوان تجريبي 4','01000000004','عميل تجريبي 3','normal','closed','u-tech','u-manager',strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','-1 day','+15 hours'),1,'demo-4');
UPDATE staff_jobs SET started_at=strftime('%Y-%m-%dT%H:%M:00Z','now','-26 hours'), completed_at=strftime('%Y-%m-%dT%H:%M:00Z','now','-23 hours') WHERE id='sj-demo-4' AND started_at IS NULL;
INSERT OR IGNORE INTO staff_job_items(id,job_id,label,sort) VALUES
 ('si-d1a','sj-demo-1','تسجيل الوصول في الموقع',1),('si-d1b','sj-demo-1','تركيب الراك',2),('si-d1c','sj-demo-1','ترتيب الكابلات',3),('si-d1d','sj-demo-1','اختبار الشبكة',4),
 ('si-d2a','sj-demo-2','فحص الطابعة',1),('si-d2b','sj-demo-2','تغيير الجزء التالف',2),
 ('si-d4a','sj-demo-4','فحص الشبكة',1);
UPDATE staff_job_items SET done=1 WHERE id='si-d4a';
INSERT OR IGNORE INTO staff_job_history(id,job_id,from_status,to_status,note,by_user) VALUES
 (9101,'sj-demo-1',NULL,'assigned','بيانات تجريبية','u-manager'),(9102,'sj-demo-2',NULL,'assigned','بيانات تجريبية','u-manager'),
 (9103,'sj-demo-3',NULL,'new','بيانات تجريبية','u-manager'),(9104,'sj-demo-4',NULL,'closed','بيانات تجريبية','u-manager');
INSERT OR IGNORE INTO staff_chats(id,customer_name,channel,status,is_demo,updated_at) VALUES
 ('sc-demo-1','عميل تجريبي 1','web','new',1,strftime('%Y-%m-%dT%H:%M:00Z','now','-20 minutes')),
 ('sc-demo-2','عميل تجريبي 2','whatsapp','new',1,strftime('%Y-%m-%dT%H:%M:00Z','now','-50 minutes')),
 ('sc-demo-3','عميل تجريبي 3','web','open',1,strftime('%Y-%m-%dT%H:%M:00Z','now','-75 minutes')),
 ('sc-demo-4','عميل تجريبي 4','web','wait',1,strftime('%Y-%m-%dT%H:%M:00Z','now','-2 hours')),
 ('sc-demo-5','عميل تجريبي 5','web','done',1,strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','-1 day','+15 hours'));
INSERT OR IGNORE INTO staff_chat_msgs(id,chat_id,side,body,at,read_at) VALUES
 (9001,'sc-demo-1','customer','رسالة تجريبية: الراوتر مش شغال',strftime('%Y-%m-%dT%H:%M:00Z','now','-22 minutes'),NULL),
 (9002,'sc-demo-1','customer','رسالة تجريبية: ممكن حد يتصل بيا؟',strftime('%Y-%m-%dT%H:%M:00Z','now','-20 minutes'),NULL),
 (9003,'sc-demo-2','customer','رسالة تجريبية: عايز عرض سعر كاميرات',strftime('%Y-%m-%dT%H:%M:00Z','now','-50 minutes'),NULL),
 (9004,'sc-demo-3','customer','رسالة تجريبية: الفاتورة وصلت غلط',strftime('%Y-%m-%dT%H:%M:00Z','now','-80 minutes'),strftime('%Y-%m-%dT%H:%M:00Z','now','-76 minutes')),
 (9005,'sc-demo-3','staff','رسالة تجريبية: هراجعها وارد عليك',strftime('%Y-%m-%dT%H:%M:00Z','now','-75 minutes'),strftime('%Y-%m-%dT%H:%M:00Z','now','-75 minutes')),
 (9006,'sc-demo-4','staff','رسالة تجريبية: ابعتلي رقم الجهاز',strftime('%Y-%m-%dT%H:%M:00Z','now','-2 hours'),strftime('%Y-%m-%dT%H:%M:00Z','now','-2 hours')),
 (9007,'sc-demo-5','customer','رسالة تجريبية: شكرًا اتحلت',strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','-1 day','+15 hours'),strftime('%Y-%m-%dT%H:%M:00','now','localtime','start of day','-1 day','+15 hours'));
