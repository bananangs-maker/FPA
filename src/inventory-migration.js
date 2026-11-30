// Schema 4 removes inventory inputs without changing sales, production or any current cost input.
const NO_INVENTORY_BACKUP_SUFFIX='-before-no-inventory-v4';
var noInventorySnapshot='',inventoryRestoreNotice='';
function preserveBeforeNoInventory(raw){noInventorySnapshot=raw;const key=workspaceStorageKey()+NO_INVENTORY_BACKUP_SUFFIX;if(!localStorage.getItem(key))localStorage.setItem(key,raw);}
function beforeNoInventoryBackup(){try{return localStorage.getItem(workspaceStorageKey()+NO_INVENTORY_BACKUP_SUFFIX)||noInventorySnapshot;}catch{return noInventorySnapshot;}}
function downloadBeforeNoInventory(){const raw=beforeNoInventoryBackup();if(!raw){toast('변경 전 백업이 없습니다.');return;}download('FPA_before_no_inventory.json',raw,'application/json');}
// Earlier safety copies remain downloadable; they are never replayed into current inputs.
function beforeFullSaleBackup(){try{return localStorage.getItem(KEY+'-before-full-sale-v1')||'';}catch{return '';}}
function downloadBeforeFullSale(){const raw=beforeFullSaleBackup();if(raw)download('FPA_before_full_sale.json',raw,'application/json');}
function beforeInventoryRestoreBackup(){try{return localStorage.getItem(KEY+'-before-inventory-restore-v3')||'';}catch{return '';}}
function downloadBeforeInventoryRestore(){const raw=beforeInventoryRestoreBackup();if(raw)download('FPA_before_inventory_restore.json',raw,'application/json');}
function migrateInventoryState(s){
 const report={converted:false,products:0};
 if(!s||![1,2,3,VERSION].includes(s.version)||!Array.isArray(s.cases))return report;
 report.converted=s.version!==VERSION;
 for(const c of s.cases){if(!c||typeof c!=='object')continue;
  if(c.costModel!=='monthly-incurred'){c.costModel='monthly-incurred';report.converted=true;}
  if(Array.isArray(c.products))for(const p of c.products){if(!p||typeof p!=='object')continue;let changed=false;for(const k of ['openingQty','openingValue','openingDA'])if(Object.hasOwn(p,k)){delete p[k];changed=true;}if(changed){report.products++;report.converted=true;}}
  if(c.variableSettings?.cells)for(const key of Object.keys(c.variableSettings.cells))if(/^products:.*:opening(Qty|Value|DA)$/.test(key)){delete c.variableSettings.cells[key];report.converted=true;}
 }
 s.version=VERSION;return report;
}
function recoveryNotice(){return '당월 제조원가 전액을 매출원가로 반영합니다. 판매량·생산량 입력은 유지했으며 변경 전 원본은 앱 정보에서 저장할 수 있습니다.';}
