-- 新增货品（契约：docs/design/new-item-contract.md v1）。只动 tj_preview。
-- 依赖：20261223_gr_print_result.sql。tj_gr_api 以 2026-12-22 读回的线上定义为底，只加分支和 session.can，
-- 应用前若线上定义又变过，必须重新以线上为底生成。
-- 幂等：if not exists / create or replace / on conflict do nothing。不含事务语句（方便整段干跑后回滚）。

create table if not exists tj_preview.tj_item_categories (
  code text primary key,
  dept_code text not null,
  dept_name text not null,
  name text not null,
  active boolean not null default true
);

create table if not exists tj_preview.tj_supplier_tags (
  supplier_code text primary key,
  tag text not null check (tag ~ '^[A-Z0-9&./+-]{1,12}$'),
  source text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table tj_preview.tj_item_requests
  add column if not exists sp1 numeric,
  add column if not exists supplier_tag text,
  add column if not exists colour text,
  add column if not exists evidence jsonb,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists created_uid uuid;

alter table tj_preview.tj_item_requests alter column status set default 'reserved';
alter table tj_preview.tj_item_requests drop constraint if exists tj_item_requests_status_check;
alter table tj_preview.tj_item_requests
  add constraint tj_item_requests_status_check check (status in ('reserved', 'created', 'needs_review', 'cancelled'));

create unique index if not exists tj_item_requests_live_code_key
  on tj_preview.tj_item_requests (item_code) where status <> 'cancelled';

alter table tj_preview.tj_item_categories enable row level security;
alter table tj_preview.tj_supplier_tags enable row level security;
alter table tj_preview.tj_item_requests enable row level security;

revoke all on table tj_preview.tj_item_categories, tj_preview.tj_supplier_tags, tj_preview.tj_item_requests
  from public, anon, authenticated, service_role;
grant select on table tj_preview.tj_item_categories, tj_preview.tj_supplier_tags, tj_preview.tj_item_requests
  to authenticated;

drop policy if exists gr_member_read on tj_preview.tj_item_categories;
create policy gr_member_read on tj_preview.tj_item_categories
  for select to authenticated using (tj_preview.tj_gr_is_member());
drop policy if exists gr_member_read on tj_preview.tj_supplier_tags;
create policy gr_member_read on tj_preview.tj_supplier_tags
  for select to authenticated using (tj_preview.tj_gr_is_member());
drop policy if exists gr_member_read on tj_preview.tj_item_requests;
create policy gr_member_read on tj_preview.tj_item_requests
  for select to authenticated using (tj_preview.tj_gr_is_member());

insert into tj_preview.tj_item_categories (code, dept_code, dept_name, name) values
  ('1010001', '101', 'AUTOMOTIVE CARE', 'AUTOMOTICE ADHESIVES'),
  ('1010002', '101', 'AUTOMOTIVE CARE', 'AUTOMOTIVE LUBRICATION'),
  ('1010003', '101', 'AUTOMOTIVE CARE', 'AUTOMOTIVE TOOLS'),
  ('1010004', '101', 'AUTOMOTIVE CARE', 'BATT & BOOSTER CABLES'),
  ('1010005', '101', 'AUTOMOTIVE CARE', 'CAR CLEANING & SUPPLIES'),
  ('1010006', '101', 'AUTOMOTIVE CARE', 'TOWING & LIFTING'),
  ('1010007', '101', 'AUTOMOTIVE CARE', 'AUTOMOTIVES CARE & ACC'),
  ('1010008', '101', 'AUTOMOTIVE CARE', 'PUTTY & FIBRE & WAX (AUTO)'),
  ('1010009', '101', 'AUTOMOTIVE CARE', 'AUTO STICKER'),
  ('1020001', '102', 'AIR TOOLS', 'AIR GRINDER'),
  ('1020002', '102', 'AIR TOOLS', 'PRESSURE HOSE'),
  ('1020003', '102', 'AIR TOOLS', 'AIR TOOL ACC'),
  ('1020004', '102', 'AIR TOOLS', 'AIR SCREWDRIVER'),
  ('1020005', '102', 'AIR TOOLS', 'AIR SPRAY GUN & ACC'),
  ('1020006', '102', 'AIR TOOLS', 'AIR NAILER & STAPLER'),
  ('1020007', '102', 'AIR TOOLS', 'AIR REGULATOR & FILTER'),
  ('1020008', '102', 'AIR TOOLS', 'AIR DRILL'),
  ('1020009', '102', 'AIR TOOLS', 'AIR SANDER'),
  ('1020010', '102', 'AIR TOOLS', 'AIR IMPACT WRENCH'),
  ('1020011', '102', 'AIR TOOLS', 'AIR RATCHET'),
  ('1020012', '102', 'AIR TOOLS', 'AIR GREASE GUN'),
  ('1020013', '102', 'AIR TOOLS', 'AIR POLISHER'),
  ('1020014', '102', 'AIR TOOLS', 'AIR HAMMER'),
  ('1020015', '102', 'AIR TOOLS', 'AIR RIVETER'),
  ('1020016', '102', 'AIR TOOLS', 'AIR BRUSHES'),
  ('1020017', '102', 'AIR TOOLS', 'AIR SAW'),
  ('1020018', '102', 'AIR TOOLS', 'AIR NEEDLE SCALER'),
  ('1030001', '103', 'BUILDING MATERIAL', 'CEMENT'),
  ('1030002', '103', 'BUILDING MATERIAL', 'GABION'),
  ('1030003', '103', 'BUILDING MATERIAL', 'CORR. SHEET/ ALU SHEET'),
  ('1030004', '103', 'BUILDING MATERIAL', 'WIRE MESH & BRC'),
  ('1030005', '103', 'BUILDING MATERIAL', 'BARBED WIRE'),
  ('1030006', '103', 'BUILDING MATERIAL', 'GALVANISED WIRE'),
  ('1030007', '103', 'BUILDING MATERIAL', 'FOIL'),
  ('1030008', '103', 'BUILDING MATERIAL', 'DRAIN & DRAIN COVER'),
  ('1030009', '103', 'BUILDING MATERIAL', 'BOARDS & PLYWOOD'),
  ('1030010', '103', 'BUILDING MATERIAL', 'BRICKS & PAVERS'),
  ('1030011', '103', 'BUILDING MATERIAL', 'CONSTRUCTION CHEMICAL'),
  ('1030013', '103', 'BUILDING MATERIAL', 'ROOFING'),
  ('1030014', '103', 'BUILDING MATERIAL', 'STEEL BARS'),
  ('1030015', '103', 'BUILDING MATERIAL', 'STRUCTURAL STEEL'),
  ('1030016', '103', 'BUILDING MATERIAL', 'WATER TANK'),
  ('1030017', '103', 'BUILDING MATERIAL', 'ALUMINIUM MATERIALS'),
  ('1030018', '103', 'BUILDING MATERIAL', 'PVC NETTING'),
  ('1030019', '103', 'BUILDING MATERIAL', 'RACKING MATERIAL'),
  ('1030020', '103', 'BUILDING MATERIAL', 'FLAT SHEET (GI & ALU)'),
  ('1030021', '103', 'BUILDING MATERIAL', 'FLAT BAR'),
  ('1030022', '103', 'BUILDING MATERIAL', 'STAGING & ACC'),
  ('1030023', '103', 'BUILDING MATERIAL', 'VENTILATOR'),
  ('1030024', '103', 'BUILDING MATERIAL', 'BM ACC'),
  ('1030025', '103', 'BUILDING MATERIAL', 'S/S ROD'),
  ('1030026', '103', 'BUILDING MATERIAL', 'GI ANGLE'),
  ('1030027', '103', 'BUILDING MATERIAL', 'POLYSTRENE'),
  ('1030028', '103', 'BUILDING MATERIAL', 'FRAME'),
  ('1030030', '103', 'BUILDING MATERIAL', 'CEILING'),
  ('1030031', '103', 'BUILDING MATERIAL', 'WOOD'),
  ('1030032', '103', 'BUILDING MATERIAL', 'SAND & CHIPPING'),
  ('1030033', '103', 'BUILDING MATERIAL', 'DOOR, WINDOW & FRAME'),
  ('1030034', '103', 'BUILDING MATERIAL', 'TIANG'),
  ('1030035', '103', 'BUILDING MATERIAL', 'TILES ACCESSORIES'),
  ('1030036', '103', 'BUILDING MATERIAL', 'CEMENT BOARD'),
  ('1040001', '104', 'ELECTRICAL', 'BATT & CHARGERS'),
  ('1040002', '104', 'ELECTRICAL', 'CONDUIT & FITTINGS'),
  ('1040004', '104', 'ELECTRICAL', 'EXT REEL'),
  ('1040005', '104', 'ELECTRICAL', 'LIGHTING & LIGHT BULBS'),
  ('1040006', '104', 'ELECTRICAL', 'PORTABLE SWITCH SOCKET OUTLET & ADAPTOR'),
  ('1040007', '104', 'ELECTRICAL', 'PLUG TOPS'),
  ('1040008', '104', 'ELECTRICAL', 'SOCKET OUTLET'),
  ('1040010', '104', 'ELECTRICAL', 'SWITCHES'),
  ('1040011', '104', 'ELECTRICAL', 'ELEC TAPE, TOOLS & TESTER'),
  ('1040012', '104', 'ELECTRICAL', 'OTHER ELEC ACC'),
  ('1040013', '104', 'ELECTRICAL', 'ELEC PRODUCTS'),
  ('1040014', '104', 'ELECTRICAL', 'ELEC CABLE'),
  ('1040015', '104', 'ELECTRICAL', 'RUBBER PAD'),
  ('1040016', '104', 'ELECTRICAL', 'TEL ACCESSORIES'),
  ('1040017', '104', 'ELECTRICAL', 'DOOR BELL'),
  ('1050001', '105', 'HARDWARE', 'FASTENERS'),
  ('1050002', '105', 'HARDWARE', 'KEY RING & ACC'),
  ('1050003', '105', 'HARDWARE', 'ADHESIVES, GLUE & TAPE'),
  ('1050004', '105', 'HARDWARE', 'CHAIN, CABLE & ROPE'),
  ('1050005', '105', 'HARDWARE', 'FURNITURE HARDWARE & ACC'),
  ('1050006', '105', 'HARDWARE', 'DOOR & WINDOW ACC'),
  ('1050007', '105', 'HARDWARE', 'FLOORS, WALLS & CEILING ACC'),
  ('1050008', '105', 'HARDWARE', 'SAFETY EQUIPMENT & ACC'),
  ('1050009', '105', 'HARDWARE', 'HANDTRUCKS'),
  ('1050010', '105', 'HARDWARE', 'LADDERS'),
  ('1050011', '105', 'HARDWARE', 'LETTERS, NUMBERS & SIGNS'),
  ('1050012', '105', 'HARDWARE', 'MAILBOXES'),
  ('1050013', '105', 'HARDWARE', 'PADLOCKS'),
  ('1050014', '105', 'HARDWARE', 'POLISHING MATERIAL'),
  ('1050015', '105', 'HARDWARE', 'HOOK/CLIP/SPRING'),
  ('1050016', '105', 'HARDWARE', 'BRACKET'),
  ('1050017', '105', 'HARDWARE', 'WHEEL & BEARING'),
  ('1050018', '105', 'HARDWARE', 'WELDING ACC'),
  ('1050019', '105', 'HARDWARE', 'CURTAIN ROD HARDWARE'),
  ('1050020', '105', 'HARDWARE', 'PACKING MATERIAL'),
  ('1050021', '105', 'HARDWARE', 'NAIL & ACC'),
  ('1050023', '105', 'HARDWARE', 'PET''S ACC'),
  ('1050024', '105', 'HARDWARE', 'HAND BELL'),
  ('1050025', '105', 'HARDWARE', 'COLORING POWDER'),
  ('1050026', '105', 'HARDWARE', 'S/S FASTENER'),
  ('1050030', '105', 'HARDWARE', 'SHOP FRONT ACC'),
  ('1060001', '106', 'HOME GOODS', 'HOME USE CLEANING MATERIALS'),
  ('1060002', '106', 'HOME GOODS', 'HOME CLEANING TOOLS'),
  ('1060003', '106', 'HOME GOODS', 'MOUSE/INSECTS CATCHING TOOLS & GLUE'),
  ('1060004', '106', 'HOME GOODS', 'BATHROOM & TOILET ACC'),
  ('1060005', '106', 'HOME GOODS', 'HINGES & HOOK'),
  ('1060006', '106', 'HOME GOODS', 'FLOOR ACC'),
  ('1060007', '106', 'HOME GOODS', 'HOME TOOLS'),
  ('1060008', '106', 'HOME GOODS', 'STORAGE'),
  ('1060009', '106', 'HOME GOODS', 'GARBAGE BAG & PLASTIC BAG'),
  ('1060011', '106', 'HOME GOODS', 'HOME PIPING'),
  ('1060012', '106', 'HOME GOODS', 'DRYING RACK'),
  ('1070002', '107', 'LAWN & GARDEN', 'GLOVES & RAIN GEAR'),
  ('1070003', '107', 'LAWN & GARDEN', 'LAWN & GARDEN TOOLS'),
  ('1070004', '107', 'LAWN & GARDEN', 'PEST CONTROL'),
  ('1070006', '107', 'LAWN & GARDEN', 'SPRAYER & ACC'),
  ('1070007', '107', 'LAWN & GARDEN', 'TRASH CANS & TRASH BAG'),
  ('1070008', '107', 'LAWN & GARDEN', 'WATERING'),
  ('1070009', '107', 'LAWN & GARDEN', 'SECATEURS & SHEARS'),
  ('1070010', '107', 'LAWN & GARDEN', 'GARDEN HOSE & RACK'),
  ('1070011', '107', 'LAWN & GARDEN', 'TRIMMER ACC'),
  ('1070012', '107', 'LAWN & GARDEN', 'GARDEN TOOL ACC'),
  ('1070013', '107', 'LAWN & GARDEN', 'PP BAG'),
  ('1080001', '108', 'MACHINERY', 'MACHINERY ACC'),
  ('1080002', '108', 'MACHINERY', 'BRUSH CUTTER'),
  ('1080003', '108', 'MACHINERY', 'CHAIN SAW'),
  ('1080004', '108', 'MACHINERY', 'WATER SUC MACHINERY'),
  ('1080005', '108', 'MACHINERY', 'PACKING MACHINE'),
  ('1080006', '108', 'MACHINERY', 'MACHINE OIL'),
  ('1080007', '108', 'MACHINERY', 'HIGH PRESSURE PUMP'),
  ('1080008', '108', 'MACHINERY', 'MACHINERY ACC'),
  ('1080009', '108', 'MACHINERY', 'SPRAYER'),
  ('1080010', '108', 'MACHINERY', 'GENERATOR'),
  ('1080011', '108', 'MACHINERY', 'HEDGE TRIMMER'),
  ('1080012', '108', 'MACHINERY', 'BLOWER'),
  ('1080013', '108', 'MACHINERY', 'ICE SHAVER'),
  ('1090001', '109', 'OUTDOOR LIVING', 'CANVAS'),
  ('1090002', '109', 'OUTDOOR LIVING', 'CANOPY & UMBRELLA'),
  ('1090003', '109', 'OUTDOOR LIVING', 'CAMPING ACC'),
  ('1090004', '109', 'OUTDOOR LIVING', 'OUTDOOR ACC'),
  ('1090005', '109', 'OUTDOOR LIVING', 'HAWKER TABLE'),
  ('1100001', '110', 'PLUMBING', 'CISTERN & ACC'),
  ('1100003', '110', 'PLUMBING', 'GI PIPE & FITTINGS'),
  ('1100004', '110', 'PLUMBING', 'PLUMBING ACC'),
  ('1100005', '110', 'PLUMBING', 'PLUMBING HARDWARE'),
  ('1100006', '110', 'PLUMBING', 'POLY PIPE & FITTINGS'),
  ('1100007', '110', 'PLUMBING', 'PLUMBING TOOLS'),
  ('1100008', '110', 'PLUMBING', 'PVC PIPE & FITTINGS'),
  ('1100009', '110', 'PLUMBING', 'SANITARYWARE & ACC'),
  ('1100010', '110', 'PLUMBING', 'S/S PIPE & FITTINGS'),
  ('1100011', '110', 'PLUMBING', 'SHOWER & TUBE'),
  ('1100014', '110', 'PLUMBING', 'TAP & FITTINGS'),
  ('1100015', '110', 'PLUMBING', 'UPVC PIPE & FITTINGS'),
  ('1100016', '110', 'PLUMBING', 'WATER FILTRATION & ACC'),
  ('1100017', '110', 'PLUMBING', 'WASHING MACHINE HOSE & ACC'),
  ('1100018', '110', 'PLUMBING', 'PLUMBING GLUE/ADHESIVE'),
  ('1100019', '110', 'PLUMBING', 'HOSE & ACC'),
  ('1100020', '110', 'PLUMBING', 'STOP COCK & VALVE'),
  ('1100021', '110', 'PLUMBING', 'WATER PUMP'),
  ('1100022', '110', 'PLUMBING', 'COPPER PIPE & FITTING'),
  ('1100023', '110', 'PLUMBING', 'GUTTER & ACC'),
  ('1100024', '110', 'PLUMBING', 'SGP FITTING'),
  ('1100025', '110', 'PLUMBING', 'GLEASE TRAP'),
  ('1110001', '111', 'PAINT', 'BRUSHES & ROLLERS'),
  ('1110002', '111', 'PAINT', 'PNT REMOVER'),
  ('1110003', '111', 'PAINT', 'PNT CHEMICAL'),
  ('1110004', '111', 'PAINT', 'WALL FIXING PRODUCT'),
  ('1110005', '111', 'PAINT', 'W/IRON PNT'),
  ('1110006', '111', 'PAINT', 'OTHER IRON PNT'),
  ('1110007', '111', 'PAINT', 'SPRAY PNT'),
  ('1110008', '111', 'PAINT', 'EXT BAR'),
  ('1110009', '111', 'PAINT', 'WALL LAQUER'),
  ('1110010', '111', 'PAINT', 'OTHER CONCRETE PNT'),
  ('1110011', '111', 'PAINT', 'PNT TOOLS'),
  ('1110012', '111', 'PAINT', 'OTHER WOOD PNT'),
  ('1110013', '111', 'PAINT', 'KTH EPOXY PAINT'),
  ('1120001', '112', 'POWER TOOLS', 'DRILL'),
  ('1120002', '112', 'POWER TOOLS', 'IMPACT DRILL'),
  ('1120003', '112', 'POWER TOOLS', 'BATT IMPACT DRILL'),
  ('1120004', '112', 'POWER TOOLS', 'SCREWDRIVER'),
  ('1120005', '112', 'POWER TOOLS', 'BATT SCREWDRIVER'),
  ('1120006', '112', 'POWER TOOLS', 'CORDLESS MULTI CUTTER'),
  ('1120007', '112', 'POWER TOOLS', 'BATT ROTARY HAMMER'),
  ('1120008', '112', 'POWER TOOLS', 'SDS PLUS ROTARY HAMMER'),
  ('1120009', '112', 'POWER TOOLS', 'SDS MAX ROTARY HAMMER'),
  ('1120010', '112', 'POWER TOOLS', 'DEMOLITION HAMMER'),
  ('1120011', '112', 'POWER TOOLS', 'STRAIGHT GRINDER'),
  ('1120012', '112', 'POWER TOOLS', 'BENCH GRINDER'),
  ('1120013', '112', 'POWER TOOLS', 'BENCH GRINDER'),
  ('1120014', '112', 'POWER TOOLS', 'ANGLE GRINDER'),
  ('1120015', '112', 'POWER TOOLS', 'BLOWER'),
  ('1120016', '112', 'POWER TOOLS', 'JIGSAW'),
  ('1120017', '112', 'POWER TOOLS', 'SABRE SAW'),
  ('1120018', '112', 'POWER TOOLS', 'CIRCULAR SAW'),
  ('1120019', '112', 'POWER TOOLS', 'PLANER'),
  ('1120020', '112', 'POWER TOOLS', 'SANDER'),
  ('1120021', '112', 'POWER TOOLS', 'POLISHER'),
  ('1120022', '112', 'POWER TOOLS', 'CONCRETE CUTTER'),
  ('1120023', '112', 'POWER TOOLS', 'BENCH TOP'),
  ('1120024', '112', 'POWER TOOLS', 'ROUTER / TRIMMER'),
  ('1120025', '112', 'POWER TOOLS', 'VACUUM CLEANER'),
  ('1120026', '112', 'POWER TOOLS', 'HOT AIR GUN'),
  ('1120027', '112', 'POWER TOOLS', 'GLUE GUN'),
  ('1120028', '112', 'POWER TOOLS', 'MEASURING TOOLS'),
  ('1120029', '112', 'POWER TOOLS', 'GRASS TRIMMER'),
  ('1120030', '112', 'POWER TOOLS', 'GRASS SHEAR'),
  ('1120031', '112', 'POWER TOOLS', 'CORDLESS SECATEUR'),
  ('1120032', '112', 'POWER TOOLS', 'CHAINSAW'),
  ('1120033', '112', 'POWER TOOLS', 'HEDGE TRIMMER'),
  ('1120034', '112', 'POWER TOOLS', 'HAND/CYLINDER/ROTARY MOWER'),
  ('1120035', '112', 'POWER TOOLS', 'HIGH PRESSURE CLEANER'),
  ('1120036', '112', 'POWER TOOLS', 'WELDING MACHINE'),
  ('1120037', '112', 'POWER TOOLS', 'AIR COMPRESSOR'),
  ('1120038', '112', 'POWER TOOLS', 'TABLE SAW'),
  ('1120039', '112', 'POWER TOOLS', 'WORK BENCH'),
  ('1120040', '112', 'POWER TOOLS', 'BATT CHARGER'),
  ('1120041', '112', 'POWER TOOLS', 'COCONUT GRINDER'),
  ('1120042', '112', 'POWER TOOLS', 'CORE CUTTER'),
  ('1120043', '112', 'POWER TOOLS', 'MAGNETIC DRILL'),
  ('1120044', '112', 'POWER TOOLS', 'DREMEL TOOLS'),
  ('1120045', '112', 'POWER TOOLS', 'MIXER'),
  ('1120046', '112', 'POWER TOOLS', 'BAND SAW'),
  ('1120047', '112', 'POWER TOOLS', 'CARBON BRUSH CAP'),
  ('1120048', '112', 'POWER TOOLS', 'DIE GRINDER'),
  ('1120049', '112', 'POWER TOOLS', 'BURNISHER'),
  ('1120050', '112', 'POWER TOOLS', 'CORDLESS CHAIN SAW'),
  ('1130001', '113', 'SELF DECO', 'BORDER'),
  ('1130002', '113', 'SELF DECO', 'VINYL TILE'),
  ('1140001', '114', 'TOOLS', 'CLAMPS & VICES'),
  ('1140002', '114', 'TOOLS', 'FLASHLIGHTS & PORTABLE LIGHTING'),
  ('1140003', '114', 'TOOLS', 'FASTENER TOOLS'),
  ('1140004', '114', 'TOOLS', 'HAND TOOLS'),
  ('1140005', '114', 'TOOLS', 'KNIFE, BLADES & SHARPENERS'),
  ('1140006', '114', 'TOOLS', 'LAYOUT & MEASURING TOOLS'),
  ('1140007', '114', 'TOOLS', 'PROTECTIVE & SAFETY EQUIPMENT'),
  ('1140008', '114', 'TOOLS', 'TOOL HOLDERS & STORAGE'),
  ('1140009', '114', 'TOOLS', 'SCRAPER'),
  ('1140010', '114', 'TOOLS', 'BRUSH'),
  ('1140011', '114', 'TOOLS', 'SAFETY TOOLS & ACC'),
  ('1140012', '114', 'TOOLS', 'WOODWORKING TOOLS'),
  ('1140013', '114', 'TOOLS', 'CONCRETE WORKING TOOLS'),
  ('1140014', '114', 'TOOLS', 'SILICONE GUN'),
  ('1140015', '114', 'TOOLS', 'WELDING TOOLS'),
  ('1140016', '114', 'TOOLS', 'HAMMER'),
  ('1140017', '114', 'TOOLS', 'TOOLS HANDLE'),
  ('1140018', '114', 'TOOLS', 'STAPLE GUN & ACC'),
  ('1140019', '114', 'TOOLS', 'HAND PUMP'),
  ('1140020', '114', 'TOOLS', 'OIL PUMP'),
  ('1140021', '114', 'TOOLS', 'MARKING TOOLS'),
  ('1140022', '114', 'TOOLS', 'TOOL SET'),
  ('1140023', '114', 'TOOLS', 'PICK UP TOOLS'),
  ('1140024', '114', 'TOOLS', 'BENDER TOOLS'),
  ('1140025', '114', 'TOOLS', 'PACKING TOOLS'),
  ('1140026', '114', 'TOOLS', 'BOX SOCKET & ACC'),
  ('1140027', '114', 'TOOLS', 'HOLE PUNCHER'),
  ('1140028', '114', 'TOOLS', 'GLASS SUCTION TOOLS'),
  ('1140029', '114', 'TOOLS', 'LUBRICANT TOOLS'),
  ('1140030', '114', 'TOOLS', 'DIE TOOLS'),
  ('1140031', '114', 'TOOLS', 'WASHING TOOLS'),
  ('1140032', '114', 'TOOLS', 'RUBBER FORM BLADE'),
  ('1150001', '115', 'POWER TOOLS ACC', 'GARDEN TOOLS ACC'),
  ('1150002', '115', 'POWER TOOLS ACC', 'DRILLING ACC (METAL)'),
  ('1150003', '115', 'POWER TOOLS ACC', 'CONCRETE & MULTI PURPOSE BIT'),
  ('1150004', '115', 'POWER TOOLS ACC', 'GLASS, TILE & CERAMIC DRILL BIT'),
  ('1150005', '115', 'POWER TOOLS ACC', 'HOLESAW (METAL,WOOD,CONCRETE)'),
  ('1150006', '115', 'POWER TOOLS ACC', 'SDS PLUS DRILL BIT (CONCRETE)'),
  ('1150007', '115', 'POWER TOOLS ACC', 'SDS PLUS DRILL BIT (WOOD)'),
  ('1150008', '115', 'POWER TOOLS ACC', 'SDS MAX DRILL BIT'),
  ('1150009', '115', 'POWER TOOLS ACC', 'SDS PLUS CHISEL'),
  ('1150010', '115', 'POWER TOOLS ACC', 'SDS MAX CHISEL'),
  ('1150011', '115', 'POWER TOOLS ACC', 'CHISEL'),
  ('1150012', '115', 'POWER TOOLS ACC', 'JIGSAW ACC'),
  ('1150013', '115', 'POWER TOOLS ACC', 'SABRE SAW ACC'),
  ('1150014', '115', 'POWER TOOLS ACC', 'CIRCULAR SAW ACC'),
  ('1150015', '115', 'POWER TOOLS ACC', 'CUT OFF MACHINE & ANGLE GRINDER ACC'),
  ('1150016', '115', 'POWER TOOLS ACC', 'SANDER & POLISHER ACC'),
  ('1150017', '115', 'POWER TOOLS ACC', 'BENCH GRINDER ACC'),
  ('1150018', '115', 'POWER TOOLS ACC', 'STRAIGHT GRINDER & ROUTER ACC'),
  ('1150019', '115', 'POWER TOOLS ACC', 'DIAMOND CUTTER ACC'),
  ('1150020', '115', 'POWER TOOLS ACC', 'S/DRIVER BIT'),
  ('1150021', '115', 'POWER TOOLS ACC', 'GLUE GUN ACC'),
  ('1150022', '115', 'POWER TOOLS ACC', 'OTHER POWER TOOLS ACC'),
  ('1150023', '115', 'POWER TOOLS ACC', 'AUGER BIT (WOOD)'),
  ('1150024', '115', 'POWER TOOLS ACC', 'MEASURING TOOLS ACC'),
  ('1150025', '115', 'POWER TOOLS ACC', 'PLANER ACC'),
  ('1150026', '115', 'POWER TOOLS ACC', 'DREMEL TOOLS ACC'),
  ('1150027', '115', 'POWER TOOLS ACC', 'MULTI CUTTER ACC'),
  ('1150028', '115', 'POWER TOOLS ACC', 'CONCRETE CUTTER ACC'),
  ('1150029', '115', 'POWER TOOLS ACC', 'COMPRESSOR ACC'),
  ('1150030', '115', 'POWER TOOLS ACC', 'WATER PUMP ACC'),
  ('1150031', '115', 'POWER TOOLS ACC', 'BRUSH CUTTER ACC'),
  ('1150032', '115', 'POWER TOOLS ACC', 'ROTARY HAMMER ACC'),
  ('1160001', '116', 'SERVICE ITEM', 'SERVICES ITEM')
on conflict (code) do nothing;

create or replace function tj_preview.tj_gr_item_request_json(r tj_preview.tj_item_requests)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  select pg_catalog.jsonb_build_object(
    'id', r.id,
    'item_code', r.item_code,
    'description', r.description,
    'uom', r.uom,
    'category', r.category,
    'cost', tj_preview.tj_gr_dec_text(r.purchase_cost),
    'sp1', tj_preview.tj_gr_dec_text(r.sp1),
    'supplier_code', r.supplier_code,
    'supplier_tag', r.supplier_tag,
    'status', r.status
  )
$function$;

create or replace function tj_preview.tj_gr_item_meta(p_data jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  perform tj_preview.tj_gr_require_role(array['staff', 'approver']);
  return pg_catalog.jsonb_build_object(
    'categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'code', c.code, 'dept_code', c.dept_code, 'dept_name', c.dept_name, 'name', c.name)
             order by c.code)
      from tj_preview.tj_item_categories c
      where c.active), '[]'::jsonb),
    'uoms', coalesce((
      select pg_catalog.jsonb_agg(u.uom order by u.n desc, u.uom)
      from (select pg_catalog.btrim(i.uom) as uom, pg_catalog.count(*) as n
            from tj_preview.tj_items i
            where pg_catalog.btrim(i.uom) <> ''
            group by 1) u), '[]'::jsonb),
    'supplier_tags', coalesce((
      select pg_catalog.jsonb_object_agg(s.supplier_code, s.tag)
      from tj_preview.tj_supplier_tags s), '{}'::jsonb)
  );
end
$function$;

create or replace function tj_preview.tj_gr_item_request_save(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid;
  v_request text;
  v_cached jsonb;
  v_field text;
  v_category text;
  v_uom text;
  v_supplier text;
  v_tag text;
  v_tag_is_new boolean := false;
  v_name text;
  v_cost numeric;
  v_sp1 numeric;
  v_colour_price numeric;
  v_dup_code text;
  v_serial bigint;
  v_row tj_preview.tj_item_requests%rowtype;
  v_result jsonb;
begin
  v_uid := tj_preview.tj_gr_require_role(array['staff', 'approver']);

  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'p_data 必须是对象');
  end if;
  -- 金额也要求字符串：不接受 JSON number（避免浮点往返）
  foreach v_field in array array['request_id', 'category', 'name', 'uom', 'cost', 'sp1', 'supplier_code'] loop
    if pg_catalog.jsonb_typeof(p_data -> v_field) is distinct from 'string'
       or pg_catalog.btrim(p_data ->> v_field) = '' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', v_field || ' 必填（字符串）',
        pg_catalog.jsonb_build_object('field', v_field));
    end if;
  end loop;
  v_request := p_data ->> 'request_id';

  -- 双击 / 重试：同一 request_id 串行，后到的直接拿到第一次的结果
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tj_item_request:' || v_request, 0));
  v_cached := tj_preview.tj_gr_request_begin('item_request_save', v_request, p_data);
  if v_cached is not null then
    return v_cached;
  end if;

  v_category := pg_catalog.btrim(p_data ->> 'category');
  if v_category !~ '^1[0-9]{6}$' or v_category in ('1111000', '1111100')
     or not exists (select 1 from tj_preview.tj_item_categories c where c.code = v_category and c.active) then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '类别不开放：' || v_category,
      pg_catalog.jsonb_build_object('field', 'category'));
  end if;

  v_uom := pg_catalog.upper(pg_catalog.btrim(p_data ->> 'uom'));
  if v_uom <> 'UNIT'
     and not exists (select 1 from tj_preview.tj_items i where pg_catalog.btrim(i.uom) = v_uom) then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '单位不在货品库里：' || v_uom,
      pg_catalog.jsonb_build_object('field', 'uom'));
  end if;

  v_supplier := pg_catalog.btrim(p_data ->> 'supplier_code');
  if not exists (select 1 from tj_preview.tj_suppliers s where s.code = v_supplier) then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '供应商不存在：' || v_supplier,
      pg_catalog.jsonb_build_object('field', 'supplier_code'));
  end if;

  v_cost := tj_preview.tj_gr_dec(p_data -> 'cost', 'cost');
  v_sp1 := tj_preview.tj_gr_dec(p_data -> 'sp1', 'sp1');
  v_colour_price := pg_catalog.ceil(v_cost * 10) / 10;
  -- COLOUR 暗码只能表示 0.10～9999.90
  if v_cost <= 0 or v_colour_price >= 10000 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '进货价必须大于 0 且不超过 9999.90',
      pg_catalog.jsonb_build_object('field', 'cost'));
  end if;
  if v_sp1 <= 0 or v_sp1 >= 1000000 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '卖价必须大于 0 且小于 1000000',
      pg_catalog.jsonb_build_object('field', 'sp1'));
  end if;
  if v_sp1 < v_colour_price and (p_data -> 'allow_below_cost') is distinct from 'true'::jsonb then
    perform tj_preview.tj_gr_fail('GR_ITEM_BELOW_COST', '卖价低于进货价（会亏本），需要确认',
      pg_catalog.jsonb_build_object('colour_price', tj_preview.tj_gr_dec_text(v_colour_price)));
  end if;

  -- 供应商小名：已有对照以对照为准；没有才收店员填的，并记住
  select s.tag into v_tag from tj_preview.tj_supplier_tags s where s.supplier_code = v_supplier;
  if v_tag is null then
    v_tag := nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_data ->> 'supplier_tag', ''))), '');
    if v_tag is not null then
      if v_tag !~ '^[A-Z0-9&./+-]{1,12}$' then
        perform tj_preview.tj_gr_fail('GR_VALIDATION', '供应商小名只能用字母、数字和 & . / + -，最多 12 个字',
          pg_catalog.jsonb_build_object('field', 'supplier_tag'));
      end if;
      v_tag_is_new := true;
    end if;
  end if;

  v_name := pg_catalog.btrim(pg_catalog.regexp_replace(p_data ->> 'name', '\s+', ' ', 'g'));
  if v_name !~ '^[ -~]*$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '品名只能用英文字母、数字和英文符号',
      pg_catalog.jsonb_build_object('field', 'name', 'reason', 'not_ascii'));
  end if;
  v_name := pg_catalog.upper(v_name);
  if v_tag is not null then
    -- 店员自己在末尾写过 'TAG'：去掉再统一加
    while pg_catalog.right(v_name, pg_catalog.length(v_tag) + 2) = '''' || v_tag || '''' loop
      v_name := pg_catalog.rtrim(pg_catalog.left(v_name, pg_catalog.length(v_name) - pg_catalog.length(v_tag) - 2));
    end loop;
  end if;
  if v_name = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '品名必填',
      pg_catalog.jsonb_build_object('field', 'name'));
  end if;
  if v_tag is not null then
    v_name := v_name || ' ''' || v_tag || '''';
  end if;
  if pg_catalog.length(v_name) > 50 then
    perform tj_preview.tj_gr_fail('GR_ITEM_NAME_TOO_LONG', '完整品名超过 50 字',
      pg_catalog.jsonb_build_object('description', v_name, 'length', pg_catalog.length(v_name), 'max', 50));
  end if;

  -- 先锁品名（跨类别同名），再锁类别（流水号）。固定顺序，不会互相死锁。
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tj_item_name:' || v_name, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tj_item_code:' || v_category, 0));

  select q.code into v_dup_code from (
    select i.code, 0 as ord from tj_preview.tj_items i where i.description = v_name
    union all
    select q2.item_code, 1 from tj_preview.tj_item_requests q2
     where q2.status <> 'cancelled' and q2.description = v_name
  ) q order by q.ord, q.code limit 1;
  if v_dup_code is not null then
    perform tj_preview.tj_gr_fail('GR_ITEM_DUPLICATE', '已经有同名的货：' || v_dup_code,
      pg_catalog.jsonb_build_object('item_code', v_dup_code, 'description', v_name));
  end if;

  select coalesce(max(pg_catalog.right(c.code, 6)::bigint), 0) + 1 into v_serial
    from (
      select pg_catalog.btrim(i.code) as code from tj_preview.tj_items i
      union all
      -- 取消过的货号也算：永不复用，旧草稿里的货号不会变成别的货
      select pg_catalog.btrim(q.item_code) from tj_preview.tj_item_requests q
    ) c
   where c.code ~ '^[0-9]{13}$' and pg_catalog.left(c.code, 7) = v_category;
  if v_serial > 999999 then
    perform tj_preview.tj_gr_fail('GR_STATE', '这个类别的货号已经用完：' || v_category);
  end if;

  if v_tag_is_new then
    insert into tj_preview.tj_supplier_tags (supplier_code, tag, source, updated_by)
    values (v_supplier, v_tag, 'staff', v_uid)
    on conflict (supplier_code) do nothing;
  end if;

  insert into tj_preview.tj_item_requests
    (item_code, description, uom, category, supplier_code, supplier_tag,
     purchase_cost, selling_price, sp1, status, created_by, created_uid)
  values
    (v_category || pg_catalog.lpad(v_serial::text, 6, '0'), v_name, v_uom, v_category, v_supplier, v_tag,
     v_cost, v_sp1, v_sp1, 'reserved', tj_preview.tj_gr_user_display(v_uid), v_uid)
  returning * into v_row;

  v_result := tj_preview.tj_gr_item_request_json(v_row);
  perform tj_preview.tj_gr_request_done('item_request_save', v_request, p_data, v_result);

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'item_request_save', 'item_request', v_row.id::text,
          pg_catalog.jsonb_build_object('item_code', v_row.item_code,
            'below_cost', v_sp1 < v_colour_price));
  return v_result;
end
$function$;

create or replace function tj_preview.tj_gr_item_request_list(p_data jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_limit int := 100;
begin
  perform tj_preview.tj_gr_require_role(array['staff', 'approver']);
  if (p_data ->> 'limit') ~ '^[0-9]{1,6}$' then
    v_limit := least(greatest((p_data ->> 'limit')::int, 1), 500);
  end if;
  return pg_catalog.jsonb_build_object('items', coalesce((
    select pg_catalog.jsonb_agg(
             tj_preview.tj_gr_item_request_json(q)
             || pg_catalog.jsonb_build_object(
                  'created_at', tj_preview.tj_gr_ts_text(q.created_at),
                  'created_by', q.created_by,
                  'erp_result', q.erp_result,
                  'po_ids', case when q.status = 'cancelled' then '[]'::jsonb else coalesce((
                    select pg_catalog.jsonb_agg(distinct h.po_id)
                    from tj_preview.tj_po_lines l
                    join tj_preview.tj_po_headers h on h.id = l.po_header_id
                    where pg_catalog.btrim(l.item_code) = q.item_code), '[]'::jsonb) end)
             order by q.created_at desc, q.item_code desc)
    from (
      select * from tj_preview.tj_item_requests x
      order by x.created_at desc, x.item_code desc
      limit v_limit
    ) q), '[]'::jsonb));
end
$function$;

create or replace function tj_preview.tj_gr_item_request_cancel(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid;
  v_row tj_preview.tj_item_requests%rowtype;
begin
  v_uid := tj_preview.tj_gr_require_role(array['staff', 'approver']);
  if (p_data ->> 'id') is null
     or (p_data ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'item_request_cancel 需要 id',
      pg_catalog.jsonb_build_object('field', 'id'));
  end if;
  select * into v_row from tj_preview.tj_item_requests where id = (p_data ->> 'id')::uuid for update;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '新增货品记录不存在');
  end if;
  if v_row.status <> 'reserved' then
    perform tj_preview.tj_gr_fail('GR_STATE', '只有「等机器人建」的记录能取消',
      pg_catalog.jsonb_build_object('status', v_row.status));
  end if;
  if exists (select 1 from tj_preview.tj_po_lines l where pg_catalog.btrim(l.item_code) = v_row.item_code) then
    perform tj_preview.tj_gr_fail('GR_STATE', '已经有采购单用了这个货号，不能取消',
      pg_catalog.jsonb_build_object('item_code', v_row.item_code));
  end if;
  update tj_preview.tj_item_requests
     set status = 'cancelled', updated_at = pg_catalog.clock_timestamp()
   where id = v_row.id
  returning * into v_row;
  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'item_request_cancel', 'item_request', v_row.id::text,
          pg_catalog.jsonb_build_object('item_code', v_row.item_code));
  return tj_preview.tj_gr_item_request_json(v_row);
end
$function$;

create or replace function tj_preview.tj_gr_item_request_for_po(p_data jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_header uuid;
  v_po text := p_data ->> 'po_id';
begin
  perform tj_preview.tj_gr_require_role(array['executor']);
  select h.id into v_header from tj_preview.tj_po_headers h where h.po_id = v_po;
  if v_header is null then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'PO 不存在',
      pg_catalog.jsonb_build_object('po_id', v_po));
  end if;
  return pg_catalog.jsonb_build_object('po_id', v_po, 'items', coalesce((
    select pg_catalog.jsonb_agg(tj_preview.tj_gr_item_request_json(q) order by q.item_code)
    from tj_preview.tj_item_requests q
    where q.status <> 'cancelled'
      and exists (select 1 from tj_preview.tj_po_lines l
                  where l.po_header_id = v_header and pg_catalog.btrim(l.item_code) = q.item_code)
  ), '[]'::jsonb));
end
$function$;

create or replace function tj_preview.tj_gr_item_request_result(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid;
  v_status text := p_data ->> 'status';
  v_row tj_preview.tj_item_requests%rowtype;
begin
  v_uid := tj_preview.tj_gr_require_role(array['executor']);
  if (p_data ->> 'id') is null
     or (p_data ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'id 必须是 uuid',
      pg_catalog.jsonb_build_object('field', 'id'));
  end if;
  if v_status is null or v_status not in ('created', 'needs_review') then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'status 只支持 created / needs_review',
      pg_catalog.jsonb_build_object('field', 'status'));
  end if;
  select * into v_row from tj_preview.tj_item_requests where id = (p_data ->> 'id')::uuid for update;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '新增货品记录不存在');
  end if;
  if (p_data ->> 'item_code') is distinct from v_row.item_code then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'item_code 与记录不一致',
      pg_catalog.jsonb_build_object('field', 'item_code'));
  end if;
  if v_row.status = 'cancelled' or (v_row.status = 'created' and v_status <> 'created') then
    perform tj_preview.tj_gr_fail('GR_STATE', '记录状态不允许改成 ' || v_status,
      pg_catalog.jsonb_build_object('status', v_row.status));
  end if;
  if v_row.status = 'created' then
    return tj_preview.tj_gr_item_request_json(v_row);
  end if;

  update tj_preview.tj_item_requests set
    status = v_status,
    erp_status = case when v_status = 'created' then 'irs_created' else 'failed' end,
    erp_result = p_data ->> 'reason',
    evidence = p_data -> 'evidence',
    updated_at = pg_catalog.clock_timestamp()
  where id = v_row.id
  returning * into v_row;

  if v_status = 'created' then
    -- selling_price = List = SP1 ÷ 0.8 往上进到 0.10
    insert into tj_preview.tj_items (code, description, uom, cost, selling_price)
    values (v_row.item_code, v_row.description, v_row.uom, v_row.purchase_cost,
            pg_catalog.ceil(v_row.sp1 * 12.5) / 10)
    on conflict (code) do nothing;
  end if;

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'item_request_result', 'item_request', v_row.id::text,
          pg_catalog.jsonb_build_object('item_code', v_row.item_code, 'status', v_status));
  return tj_preview.tj_gr_item_request_json(v_row);
end
$function$;

revoke all on function tj_preview.tj_gr_item_request_json(tj_preview.tj_item_requests) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_meta(jsonb) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_request_save(jsonb) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_request_list(jsonb) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_request_cancel(jsonb) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_request_for_po(jsonb) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_item_request_result(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
  v_uid uuid := auth.uid();
  v_roles text[];
  v_is_member boolean;
begin
  if v_uid is null then
    perform tj_preview.tj_gr_fail('GR_AUTH_REQUIRED', '需要真实登录用户（auth.uid() 为空）');
  end if;
  if p_action is null or btrim(p_action) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'p_action 必填');
  end if;

  v_roles := tj_preview.tj_gr_roles();
  v_is_member := tj_preview.tj_gr_is_member();

  -- 读动作也必须 membership（definer 会绕过 RLS，不能只靠表策略）
  if p_action in ('receipt_list', 'receipt_get', 'po_get') then
    perform tj_preview.tj_gr_require_role(array['staff', 'approver', 'executor']);
  end if;

  case p_action
    when 'session' then
      v_result := pg_catalog.jsonb_build_object(
        'user_id', v_uid,
        'roles', to_jsonb(v_roles),
        'is_admin', ('admin' = any (v_roles)),
        'active', v_is_member,
        -- 实际可用动作（按真实角色计算；不依赖 UI 声明）
        'can', pg_catalog.jsonb_build_object(
          'receipt_list', v_is_member,
          'receipt_get', v_is_member,
          'receipt_save', (v_roles && array['staff','approver']),
          'receipt_submit', (v_roles && array['staff','approver']),
          'receipt_approve', (v_roles && array['approver']),
          'receipt_release', (v_roles && array['approver']),
          'mapping_set', (v_roles && array['approver']),
          'task_claim', (v_roles && array['executor']),
          'task_result', (v_roles && array['executor']),
          'task_post_report', (v_roles && array['executor']),
          'po_get', v_is_member,
          'po_save', (v_roles && array['staff','approver']),
          'po_push', (v_roles && array['staff','approver']),
          'po_mapping_ack', (v_roles && array['executor','approver']),
          'po_ack', exists (
            select 1 from pg_catalog.pg_proc p
            join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'tj_preview' and p.proname = 'tj_po_ack_ingest'
          ),
          'combine_create', (v_roles && array['staff','approver']),
          'combine_submit', (v_roles && array['staff','approver']),
          'combine_approve', (v_roles && array['approver']),
          'combine_cancel', (v_roles && array['staff','approver']),
          'item_request_save', (v_roles && array['staff','approver']),
          'item_request_for_po', (v_roles && array['executor']),
          'item_request_result', (v_roles && array['executor'])
        )
      );
    when 'receipt_list' then
      v_result := tj_preview.tj_gr_receipt_list(p_data);
    when 'receipt_get' then
      if not exists (select 1 from tj_preview.tj_gr_receipt_events where id = (p_data ->> 'id')::uuid) then
        perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '收货事件不存在');
      end if;
      v_result := tj_preview.tj_gr_event_json((p_data ->> 'id')::uuid);
    when 'receipt_save' then
      v_result := tj_preview.tj_gr_receipt_save(p_data);
    when 'receipt_submit' then
      v_result := tj_preview.tj_gr_receipt_submit(p_data);
    when 'receipt_approve' then
      v_result := tj_preview.tj_gr_receipt_approve(p_data);
    when 'receipt_release' then
      v_result := tj_preview.tj_gr_receipt_release(p_data);
    when 'task_claim' then
      v_result := tj_preview.tj_gr_task_claim(p_data);
    when 'task_result' then
      v_result := tj_preview.tj_gr_task_result(p_data);
    when 'task_post_report' then
      v_result := tj_preview.tj_gr_task_post_report(p_data);
    when 'mapping_set' then
      v_result := tj_preview.tj_gr_mapping_set(p_data);
    when 'po_get' then
      if (p_data ->> 'id') is null or nullif(p_data ->> 'id','')::uuid is null then
        perform tj_preview.tj_gr_fail('GR_VALIDATION', 'po_get 需要 id');
      end if;
      v_result := tj_preview.tj_gr_po_json((p_data ->> 'id')::uuid);
      if v_result is null then
        perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'PO 不存在',
          pg_catalog.jsonb_build_object('id', p_data ->> 'id'));
      end if;
    when 'po_save' then
      v_result := tj_preview.tj_gr_po_save(p_data);
    when 'po_push' then
      v_result := tj_preview.tj_gr_po_push(p_data);
    when 'po_mapping_ack' then
      v_result := tj_preview.tj_gr_po_mapping_ack(p_data);
    when 'combine_create' then
      v_result := tj_preview.tj_gr_combine_create(p_data);
    when 'combine_submit' then
      v_result := tj_preview.tj_gr_combine_submit(p_data);
    when 'combine_approve' then
      v_result := tj_preview.tj_gr_combine_approve(p_data);
    when 'combine_cancel' then
      v_result := tj_preview.tj_gr_combine_cancel(p_data);
    when 'item_meta' then
      v_result := tj_preview.tj_gr_item_meta(p_data);
    when 'item_request_save' then
      v_result := tj_preview.tj_gr_item_request_save(p_data);
    when 'item_request_list' then
      v_result := tj_preview.tj_gr_item_request_list(p_data);
    when 'item_request_cancel' then
      v_result := tj_preview.tj_gr_item_request_cancel(p_data);
    when 'item_request_for_po' then
      v_result := tj_preview.tj_gr_item_request_for_po(p_data);
    when 'item_request_result' then
      v_result := tj_preview.tj_gr_item_request_result(p_data);
    else
      perform tj_preview.tj_gr_fail('GR_VALIDATION', '未知动作：' || p_action,
        pg_catalog.jsonb_build_object('action', p_action));
  end case;

  return v_result;
exception
  when others then
    -- 已是本模块的可识别 JSON 错误 → 原样抛出
    if sqlerrm like '{%' and sqlerrm like '%"code":%' then
      raise;
    end if;
    raise exception using
      errcode = 'P0001',
      message = pg_catalog.jsonb_build_object(
        'code', 'GR_DB_ERROR',
        'message', sqlerrm,
        'detail', pg_catalog.jsonb_build_object('sqlstate', sqlstate)
      )::text;
end
$function$;

notify pgrst, 'reload schema';
