/* MF-156b (Matt Landsberg, Dec 14 2026): the scheduling columns of public.deals are no longer readable directly by signed-in users
 * (migration 20261215100000_mf156b_deal_schedule_columns.sql). Reads list the readable columns (DEAL_READ_COLS) and get the scheduling
 * columns from public.deal_schedule_fields(deal ids), which returns only a buyer's or seller's own side and everything to agents and staff.
 * Before that database file is applied the function is missing; the read then falls back to selecting the columns from deals, as today.
 * Keep DEAL_READ_COLS in step with the deals table: a new column must be granted to authenticated and added here. */
export const DEAL_SCHEDULE_COLS = ["sched_buyer_ask","sched_buyer_date","sched_buyer_time","sched_buyer_place","sched_buyer_office_id","sched_buyer_office_name","sched_buyer_street","sched_buyer_city","sched_buyer_state","sched_buyer_zip","sched_buyer_notes","sched_buyer_ron","sched_buyer_by","buyer_sign_status","buyer_signed_on","buyer_place_kind","buyer_office_id","buyer_signing_date","buyer_signing_time","buyer_manual_street","buyer_manual_city","buyer_manual_state","buyer_manual_zip","settlement_agent_name","settlement_agent_profile_id","settlement_agent_confirmed","settlement_agent_phone","settlement_agent_email","sched_seller_ask","sched_seller_date","sched_seller_time","sched_seller_place","sched_seller_office_id","sched_seller_office_name","sched_seller_street","sched_seller_city","sched_seller_state","sched_seller_zip","sched_seller_notes","sched_seller_ron","sched_seller_by","seller_sign_status","seller_signed_on","seller_place_kind","seller_office_id","seller_signing_date","seller_signing_time","seller_manual_street","seller_manual_city","seller_manual_state","seller_manual_zip","seller_settlement_agent_name","seller_settlement_agent_profile_id","seller_settlement_agent_confirmed","seller_settlement_agent_phone","seller_settlement_agent_email","scheduled_at","scheduled_location","scheduled_note","scheduled_by","scheduled_confirmed_at","scheduled_office_id","scheduled_by_role","closing_time","closing_manual_street","closing_manual_city","closing_manual_state","closing_manual_zip","scheduling_processor_notes"];
export const DEAL_READ_COLS = "id,file_number,street,city,state,zip,transaction_type,stage,status,open_date,closing_date,purchase_price,loan_amount,lender_name,lender_contact,lender_email,lender_phone,notes,processor_id,sales_person_id,created_by,created_at,emd_amount,emd_due_date,county,primary_residence,first_time_buyer,title_review_status,loan_id_number,loss_payee_name,uses_mers,funding_type,first_payment_date,interest_type,loan_type,contract_date,listing_commission_pct,listing_commission_amount,buyer_commission_pct,buyer_commission_amount,seller_concessions,emd_holder,emd_received,emd_received_date,emd_received_amount,alta_received,alta_received_date,alta_document_id,preprocessor_user_id,is_demo,cla_representation,tc_user_id,closer_name,closer_profile_id,lender_address,cpl_address,cpl_same_as_lender,mortgage_broker_name,latitude,longitude,parcel_id,financial,lender_history,parcel_ids,disbursement_date,mortgage_broker_contact,mortgage_broker_phone,mortgage_broker_email,mortgage_broker_address,milestones_done,emd_additional_amount";
const CHUNK = 1000;

// fills the scheduling fields (camelCase) into the given deal rows, in place; returns the rows
export async function withScheduleFields(sb, camel, rows) {
  const list = (Array.isArray(rows) ? rows : [rows]).filter((r) => r && r.id);
  if (!list.length) return rows;
  const ids = [...new Set(list.map((r) => r.id))];
  const chunks = []; for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  const byId = new Map();
  const viaRpc = await Promise.all(chunks.map(async (c) => { try { const r = await sb.rpc('deal_schedule_fields', { p_deals: c }); return r && !r.error ? (r.data || []) : (missingFn(r.error) ? null : []); } catch (e) { return []; } }));
  if (viaRpc.every((x) => x !== null)) viaRpc.flat().forEach((r) => byId.set(r.deal_id, camel(r.fields || {})));
  else {
    // the database file is not applied yet: the columns are still readable on deals
    const old = await Promise.all(chunks.map(async (c) => { try { const r = await sb.from('deals').select('id,' + DEAL_SCHEDULE_COLS.join(',')).in('id', c); return r && !r.error ? (r.data || []) : []; } catch (e) { return []; } }));
    old.flat().forEach((r) => { const { id, ...rest } = r; byId.set(id, camel(rest)); });
  }
  for (const r of list) Object.assign(r, byId.get(r.id) || {});
  return rows;
}
const missingFn = (err) => !!err && (err.code === 'PGRST202' || err.code === '42883' || /deal_schedule_fields/.test(String(err.message || '')) && /(not find|does not exist)/i.test(String(err.message || '')));

// MF-188 (Matt Landsberg, Dec 27 2026): a file link opened while signed in to an account that is not on that file reads no row
// (the database rightly hides it), and .single() answered with the raw "Cannot coerce the result to a single JSON object".
// That one case becomes a plain message the file page recognizes. Access is unchanged; every other error is passed through as before.
export const FILE_UNAVAILABLE = 'This file is not available for the account you are signed in with.';
export function fileRow(r, ok) {
  const e = r && r.error;
  if (e && (e.code === 'PGRST116' || /cannot coerce the result to a single json object|json object requested, multiple \(or no\) rows/i.test(e.message || ''))) {
    const err = new Error(FILE_UNAVAILABLE); err.fileUnavailable = true; throw err;
  }
  return ok(r);
}
