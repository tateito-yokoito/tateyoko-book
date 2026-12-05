import {TEST_SUPABASE_URL} from './publicTestSafety.js';

export function createFamilyDeliveryAccess(client,projectId) {
  if(client.supabaseUrl.replace(/\/$/,'')!==TEST_SUPABASE_URL)throw Error('TEST専用の設定です。');
  const call=async(name,patch={})=>{
    const {data,error}=await client.rpc(name,{p:projectId,...patch});
    if(error || !data?.delivery_suppressed)throw Error('お届け設定を保存できませんでした。');
    return data;
  };
  return {
    load:()=>call('family_test_delivery_preferences'),
    saveSchedules:schedules=>call('family_save_test_delivery',{schedules}),
    saveSms:enabled=>call('family_save_test_delivery',{sms_requested:enabled}),
  };
}

// These rows belong to the signed-in recipient. An account-wide fallback
// schedule must never be presented as an active schedule for this BOOK.
export async function loadBookDeliveryPreference(client, userId, projectId) {
  const [preference, schedules] = await Promise.all([
    client.from('notification_preferences')
      .select('user_id,email_enabled,sms_enabled,line_enabled,phone_number,phone_verified_at,is_active')
      .eq('user_id',userId).maybeSingle(),
    client.from('notification_schedules')
      .select('id,weekday,hour,minute,enabled,sort_order')
      .eq('user_id',userId).eq('book_project_id',projectId).eq('enabled',true)
      .order('sort_order'),
  ]);
  if (preference.error || schedules.error) throw preference.error || schedules.error;
  return { ...preference.data, schedules:schedules.data || [] };
}

const bookDeliveryReturnKey = (userId,projectId) => 'tateyoko:book-delivery-return:' + userId + ':' + projectId;

export function rememberBookDeliveryReturn(storage,userId,projectId,scene) {
  storage.setItem(bookDeliveryReturnKey(userId,projectId),JSON.stringify({scene,at:Date.now()}));
}

export function takeBookDeliveryReturn(storage,userId,projectId) {
  const key = bookDeliveryReturnKey(userId,projectId);
  const raw = storage.getItem(key);
  storage.removeItem(key);
  try {
    const entry = JSON.parse(raw);
    if (entry && Date.now()-entry.at >= 0 && Date.now()-entry.at < 15*60_000
      && ['settings','theme'].includes(entry.scene)) return entry.scene;
  } catch { /* Ignore an expired or invalid return marker. */ }
  return null;
}
