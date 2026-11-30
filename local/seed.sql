-- UNO POS local seed: demo company data for the local build. All products are
-- flagged is_demo=1. Users/roles/PIN are seeded by server.js (hashed at runtime).
INSERT OR IGNORE INTO core_company(id,name_ar,name_en,phone,address,tax_id,commercial_reg,is_placeholder)
 VALUES(1,'أونو للخدمات التكنولوجية','Uno Technology Services','01505946321','فرشوط، قنا (بيانات تجريبية)','',NULL,1);
INSERT OR IGNORE INTO core_tax_settings(id,vat_rate,vat_enabled,prices_include_vat) VALUES(1,14,1,1);

INSERT OR IGNORE INTO core_branches(id,kind,name_ar,active) VALUES
 ('wh-1','warehouse','المخزن الرئيسي',1),
 ('br-1','branch','فرشوط',1);

INSERT OR IGNORE INTO categories(id,name_ar,name_en,sort) VALUES
 ('cat-drinks','مشروبات','Drinks',1),('cat-dairy','ألبان','Dairy',2),('cat-bakery','مخبوزات','Bakery',3),
 ('cat-snacks','سناكس','Snacks',4),('cat-grocery','بقالة','Grocery',5),('cat-household','منظفات','Household',6);

INSERT OR IGNORE INTO products(id,name_ar,name_en,price,barcode,scale_code,category_id,is_demo,active) VALUES
 ('p-water','مياه معدنية 600مل','Water 600ml',10.00,'6221000000011',NULL,'cat-drinks',1,1),
 ('p-soda','كانز صودا 330مل','Soda can 330ml',25.00,'6221000000028',NULL,'cat-drinks',1,1),
 ('p-juice','عصير برتقال 1ل','Orange juice 1L',35.00,'6221000000035',NULL,'cat-drinks',1,1),
 ('p-milk','حليب كامل الدسم 1ل','Full cream milk 1L',42.00,'6221000000042',NULL,'cat-dairy',1,1),
 ('p-yogurt','زبادي 100جم','Yogurt 100g',7.50,'6221000000059',NULL,'cat-dairy',1,1),
 ('p-cheese','جبنة رومي (بالوزن)','Roumi cheese (weighted)',240.00,NULL,'2001','cat-dairy',1,1),
 ('p-bread','عيش بلدي','Baladi bread',3.00,'6221000000066',NULL,'cat-bakery',1,1),
 ('p-croissant','كرواسون','Croissant',15.00,'6221000000073',NULL,'cat-bakery',1,1),
 ('p-chips','شيبسي 40جم','Chips 40g',10.00,'6221000000080',NULL,'cat-snacks',1,1),
 ('p-biscuit','بسكويت شاي','Tea biscuits',12.00,'6221000000097',NULL,'cat-snacks',1,1),
 ('p-rice','أرز 1كجم','Rice 1kg',38.00,'6221000000103',NULL,'cat-grocery',1,1),
 ('p-oil','زيت 700مل','Oil 700ml',65.00,'6221000000110',NULL,'cat-grocery',1,1),
 ('p-sugar','سكر 1كجم','Sugar 1kg',32.00,'6221000000127',NULL,'cat-grocery',1,1),
 ('p-tomato','طماطم (بالوزن)','Tomatoes (weighted)',25.00,NULL,'2002','cat-grocery',1,1),
 ('p-soap','صابون غسيل','Laundry soap',28.00,'6221000000134',NULL,'cat-household',1,1),
 ('p-bleach','مطهر 1ل','Bleach 1L',22.00,'6221000000141',NULL,'cat-household',1,1);

INSERT OR IGNORE INTO core_item_settings(product_id,sold_by,unit_code,qty_step) VALUES
 ('p-cheese','weight','kg',0.25),('p-tomato','weight','kg',0.25);

-- stock in base sale units: pieces for unit items, GRAMS for weighted (price is per kg)
INSERT OR IGNORE INTO core_stock_levels(product_id,warehouse_id,qty)
 SELECT id,'wh-1',CASE WHEN id IN ('p-cheese','p-tomato') THEN 25 ELSE 100 END FROM products;

INSERT OR IGNORE INTO core_partners(id,kind,name,phone,credit_limit,balance,active) VALUES
 ('c-ahmed','customer','أحمد محمود','01000000001',5000,0,1),
 ('c-nour','both','شركة النور','01000000002',20000,0,1),
 ('c-sara','customer','سارة علي','01000000003',0,0,1);

INSERT OR IGNORE INTO core_pos_settings(company_id,return_window_days,max_disc_pct,pin_hash)
 VALUES('local-company',14,10,NULL);

INSERT OR IGNORE INTO core_doc_settings(company_id,cfg)
 VALUES('local-company','{"text":{"phone":"01505946321"},"tax_fallback_phone":true}');
INSERT OR IGNORE INTO core_print_defaults(company_id,cfg)
 VALUES('local-company','{"receipt":{"tpl":"th80","copies":1,"arabic":"raster","codepage":50,"cut":true,"drawer":false}}');
INSERT OR IGNORE INTO receipt_footer(id,data) VALUES(1,'{}');
INSERT OR IGNORE INTO currency_settings(id,second_currency,show_second) VALUES(1,NULL,0);

-- role -> permission registry (faithful to reviewed grants)
INSERT OR IGNORE INTO perm_registry(role,perm) VALUES
 ('admin','core'),('admin','pos_price_override'),('admin','pos_line_delete'),('admin','pos_open_drawer'),
 ('manager','pos'),('manager','pos_sell'),('manager','pos_discount'),('manager','pos_return'),
 ('manager','pos_credit'),('manager','pos_report'),('manager','pos_close_shift'),('manager','pos_cash_move'),
 ('manager','pos.manager'),('manager','inventory.view'),('manager','sales'),
 ('cashier','pos'),('cashier','pos_sell'),('cashier','pos_close_shift'),('cashier','pos_cash_move');
