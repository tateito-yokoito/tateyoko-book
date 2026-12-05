const table = 'family_record_assets';
const bucket = 'family-record-media';
const shelfFields = 'id,asset_type,adjustment_id,title,caption,event_year,event_month,event_day,created_at,family_record_people(person_id)';
const originalPath = id => id + '/original';
const adjustmentPath = (id, adjustmentId) => id + '/adjusted-' + adjustmentId;

export function createFamilyRecordShelfStore(client, userId, familyId, personId) {
  const storage = client.storage.from(bucket);
  const path = name => userId + '/' + name;

  async function upload(name, file) {
    const { error } = await storage.upload(path(name), file, { contentType:file.type, cacheControl:'0' });
    if (error && String(error.statusCode) !== '409' && error.error !== 'Duplicate') throw error;
  }

  async function download(name) {
    const { data, error } = await storage.download(path(name));
    if (error) throw error;
    return data;
  }

  return {
    async load() {
      const pageSize = 100;
      const result = [];
      for (let offset = 0;; offset += pageSize) {
        const fields = personId ? shelfFields + ',selected_person:family_record_people!inner(person_id)' : shelfFields;
        const query = client.from(table).select(fields)
          .eq('owner_user_id',userId).eq('family_id',familyId).eq('ready',true);
        if (personId) query.eq('selected_person.person_id',personId);
        const { data, error } = await query.order('created_at',{ascending:false}).order('id').range(offset,offset + pageSize - 1);
        if (error) throw error;
        result.push(...data.map(row => ({
          id:row.id, kind:row.asset_type, adjustmentId:row.adjustment_id, existing:true,
          title:row.title, memo:row.caption, year:row.event_year, month:row.event_month, day:row.event_day,
          createdAt:row.created_at, personIds:row.family_record_people.map(person => person.person_id),
        })));
        if (data.length < pageSize) return result;
      }
    },

    loadOriginal(record) {
      return download(originalPath(record.id));
    },

    loadMedia(record) {
      return download(record.adjustmentId ? adjustmentPath(record.id, record.adjustmentId) : originalPath(record.id));
    },

    async save(records) {
      const updates = [];
      for (const record of records) {
        if (record.file && !record.existing) {
          const { error } = await client.from(table).upsert(
            { id:record.id, family_id:familyId, asset_type:record.kind },
            { onConflict:'id', ignoreDuplicates:true },
          );
          if (error) throw error;
          await upload(originalPath(record.id),record.file);
        }
        let adjustmentId = record.adjustmentId || null;
        if (record.adjustedFile) {
          adjustmentId = crypto.randomUUID();
          await upload(adjustmentPath(record.id,adjustmentId),record.adjustedFile);
        }
        updates.push({
          id:record.id, title:record.title || '', caption:record.memo || '', adjustment_id:adjustmentId,
          event_year:Number(record.year) || null, event_month:Number(record.month) || null, event_day:Number(record.day) || null,
        });
      }
      const { error } = await client.rpc('save_family_record_shelf',{
        input_records:updates, input_people:records[0].personIds,
      });
      if (error) throw error;
      return records.map((record,index) => ({
        ...record, file:undefined, adjustedFile:undefined, adjustmentId:updates[index].adjustment_id, existing:true,
      }));
    },
  };
}
