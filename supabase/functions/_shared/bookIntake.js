export const choices = {
  relation: ['ご自身','父','母','祖父','祖母','その他'],
  age: ['40代以下','50代','60代','70代','80代','90代以上'],
  format: ['電話','オンライン','対面','相談して決めたい'],
  contact: ['電話','メール','どちらでも'],
  time: ['いつでも','午前中','午後','夕方以降'],
}
export function ageBand(person, now = new Date()) {
  const {birth_year:y,birth_month:m,birth_day:d} = person || {}
  if (!Number.isInteger(y)) return ''
  const year=now.getUTCFullYear(), month=now.getUTCMonth()+1, day=now.getUTCDate()
  const band = age => age<0 || age>125 ? '' : choices.age[Math.max(0,Math.min(5,Math.floor(age/10)-4))]
  const earliest = year-y-Number(month<(m||1) || (month===(m||1)&&day<(d||1)))
  const latest = year-y-Number(month<(m||12) || (month===(m||12)&&day<(d||31)))
  return band(earliest)===band(latest) ? band(earliest) : ''
}
export function relationOf(person, selfIds, edges) {
  if (!person?.id) return ''
  if (selfIds.includes(person.id)) return 'ご自身'
  if (!['female','male'].includes(person.gender)) return ''
  const parents = ids => edges.filter(e=>ids.includes(e.person_b_id) && e.parentage_kind!=='unconfirmed' &&
    !e.archived_at && e.relation_type==='parent_child').map(e=>e.person_a_id)
  const direct=parents(selfIds)
  const parent=person.gender==='female'?'母':'父'
  return direct.includes(person.id)?parent:parents(direct).includes(person.id)?'祖'+parent:''
}
const clean = value => typeof value==='string' ? value.trim() : ''
export function validateIntake(input) {
  const v=input || {}, data={}, errors={}
  for(const key of ['relation','age','format','contact']){
    if(choices[key].includes(v[key])) data[key]=v[key]
    else errors[key]='選択してください。'
  }
  function field(k,max,message){
    const value=clean(v[k])
    if(!value || value.length>max || /[\r\n]/.test(value)) errors[k]=message
    else data[k]=value
  }
  field('name',100,'購入者のお名前を入力してください。')
  if(data.format==='対面') field('area',100,'都道府県・市区町村を入力してください。')
  if(data.contact && data.contact!=='メール'){
    const phone=clean(v.phone).normalize('NFKC').replace(/[\s()ー‐–−-]/g,'').replace(/^\+81/,'0')
    if(!/^(?:0[5789]0\d{8}|0(?![5789]0)[1-9]\d{8})$/.test(phone)) errors.phone='市外局番から10〜11桁で入力してください。'
    else data.phone=phone
    data.time=choices.time.includes(v.time)?v.time:'いつでも'
  }
  if(data.contact && data.contact!=='電話'){
    const email=clean(v.email)
    if(email.length>254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email='メールアドレスを確認してください。'
    else data.email=email
  }
  data.notes=clean(v.notes)
  if(data.notes.length>500) errors.notes='500文字以内で入力してください。'
  return {errors,data:Object.keys(errors).length?null:data}
}
export function waitText(method) {
  return method==='電話'?'スタッフからのお電話をお待ちください。':method==='メール'?'スタッフからのメールをお待ちください。':method==='どちらでも'?'スタッフから電話またはメールでご連絡します。':'スタッフからのご連絡をお待ちください。'
}

// Only parse the fixed questionnaire, never the free-form reply.
export function consultationDefaults(row) {
  if (!row) return {}
  const text=(row.consultation_text||'').split(/^Q11 /m)[0]
  const contact=text.match(/^Q10 ご希望の連絡方法：(.*)$/m)?.[1]
  const age=text.match(/^Q2 [^\n：]+：(.*)$/m)?.[1]
  return Object.fromEntries(Object.entries({
    name:row.contact_name,phone:row.contact_phone,email:row.contact_email,
    age:choices.age.includes(age)?age:null,
    relation:/^Q8 ご本人との関係：ご本人$/m.test(text)?'ご自身':null,
    contact:contact==='どれでもよい'?'どちらでも':choices.contact.includes(contact)?contact:null,
  }).filter(([,value])=>value))
}
