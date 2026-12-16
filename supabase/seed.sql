-- Development-only catalog entries copied from the product brief.
-- No networks, rates, wallets, accounts, customers, or order history are seeded.
insert into public.assets(symbol,display_name,enabled,public_visible,ask_before_sending,display_order)
values
 ('PI','Pi',true,true,true,10),
 ('SIDRA','Sidra',true,true,true,20),
 ('USDT','Tether',true,true,true,30),
 ('RUBI','Rubi',true,true,true,40),
 ('MEC','MEC',true,true,true,50),
 ('VERY','Very',true,true,true,60),
 ('ITLG','ITLG',true,true,true,70)
on conflict(symbol) do nothing;
