import { familyStorageFullMessage } from './lib/familyStorage.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Crop, ImagePlus, Images, Play } from 'lucide-react';
import { PhotoCorrectionFlow } from './App.jsx';
import { treeNeighbors } from './lib/familyTreeModel.js';
import FamilyEventFields from './FamilyEventFields.jsx';
import { FamilyRecordEditor, FamilyRecordMetadata } from './FamilyRecordEditor.jsx';
import FamilyRecordTimelineTargets from './FamilyRecordTimelineTargets.jsx';
import RelatedPeoplePicker from './RelatedPeoplePicker.jsx';
import { timelineAssetType, timelinePhotoAccept, validateFamilyMediaFiles, TIMELINE_ATTACHMENT_LIMIT, timelineAttachmentLimitMessage } from './lib/familyTimelinePhotos.js';
import { loadPreviewRecords, savePreviewRecords } from './lib/familyRecordsPreviewStore.js';
import RecordMedia from './FamilyRecordMedia.jsx';
import { FamilyTimelineViewer } from './FamilyTimelinePhotos.jsx';
import FamilyRecordSharing, { RecordScopeIcon, recordScopeLabels } from './FamilyRecordSharing.jsx';

const recordTitleLimit = 100;

const previewStore = {
  load:loadPreviewRecords,
  async save(records) {
    await savePreviewRecords(records);
    return records;
  },
};

function dateLabel({ year, month, day }) {
  return year ? `${year}年${month ? `${month}月` : ''}${month && day ? `${day}日` : ''}` : '';
}

export default function FamilyRecordShelf({ person, people, relations = [], groups = [], timelineEvents = [], eventEditingEnabled = false, onTimelineChanged, initialRecordId, initialEditorId, onEditorDone, initialUpload, allowEdits = true, samples = [], store = previewStore }) {
  const [stored, setStored] = useState(() => store.peek?.() ?? null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [eventSearch, setEventSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [correctionFile, setCorrectionFile] = useState(null);
  const [openingCorrection, setOpeningCorrection] = useState(false);
  const [pageScope, setPageScope] = useState(null);
  const [pageScopeError, setPageScopeError] = useState(false);
  const [eventScopeSettings, setEventScopeSettings] = useState(null);
  const [eventScopeError, setEventScopeError] = useState(false);
  const [pageDraft, setPageDraft] = useState(null);
  const [reading, setReading] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [publicationOptions,setPublicationOptions] = useState(null);
  const [publicationStatus,setPublicationStatus] = useState(null);
  const [recentEvents, setRecentEvents] = useState([]);
  const [compactView, setCompactView] = useState(false);
  const [groupByDecade, setGroupByDecade] = useState(false);
  const [openEvent, setOpenEvent] = useState(null);
  const eventHeading = useRef(null);
  const pendingSubmission = useRef(null);
  useEffect(() => setRecentEvents([]), [person.id]);
  useEffect(() => {
    if (!allowEdits || !store.timelinePublicationOptions) return;
    let active=true;
    store.timelinePublicationOptions().then(value=>{if(active)setPublicationOptions(value);})
      .catch(()=>{if(active)setError('年表への掲載方法を確認できませんでした。');});
    return ()=>{active=false;};
  },[allowEdits,store]);
  const editorHeading = useRef(null);
  const consumedUpload = useRef(null);
  const editorMode = draft?.mode;
  const editorIndex = draft?.index;

  useEffect(() => {
    if (!editorMode || !editorHeading.current) return;
    editorHeading.current.focus({ preventScroll:true });
    editorHeading.current.scrollIntoView({ block:'start' });
  }, [editorMode, editorIndex]);

  useEffect(() => {
    let active = true;
    setError('');
    setPageScopeError(false);
    if (store.contextual) store.settings().then(settings => {
      if (active) setPageScope(settings);
    }).catch(() => { if (active) setPageScopeError(true); });
    store.load().then(async rows => {
      if (!active) return;
      setStored(rows);
      const targetId = initialEditorId || initialRecordId;
      if (!targetId) return;
      const target = rows.find(row => row.id === targetId && row.personIds.includes(person.id));
      if (!target) { setError('この記録を開けませんでした。'); return; }
      if (!allowEdits || !initialEditorId || target.canEdit === false) { setReading(target); return; }
      const editable = store.forEdit ? await store.forEdit(target) : target;
      if (active) setDraft({mode:'edit', personIds:editable.personIds, record:editable, sharing:editable.sharing});
    }).catch(() => {
      if (active) setError('記録を読み込めませんでした。');
    });
    return () => { active = false; };
  }, [store, initialRecordId, initialEditorId, person.id, reload, allowEdits]);

  const record = draft?.record;
  const hasTimelineDate = Boolean(record?.title?.trim() && Number.isInteger(Number(record.year))
    && Number(record.year) >= 1 && Number(record.year) <= 9999);
  const publicationActive=Boolean(publicationOptions?.active);
  const savedRecordId = draft?.mode === 'edit' || draft?.mode === 'read' ? record?.id : null;
  useEffect(() => {
    if (!publicationActive || !savedRecordId || !store.timelinePublicationStatus) return;
    let current = true;
    setPublicationStatus(null);
    store.timelinePublicationStatus(savedRecordId)
      .then(status => { if (current) setPublicationStatus({id:savedRecordId,status:status || 'unavailable'}); })
      .catch(() => { if (current) setPublicationStatus({id:savedRecordId,status:'unavailable'}); });
    return () => { current = false; };
  }, [publicationActive, savedRecordId, store]);
  const timelineStatus = !savedRecordId ? 'available'
    : publicationStatus?.id === savedRecordId ? publicationStatus.status : null;
  const readOnly = draft?.mode === 'read';
  const publicationTarget=publicationOptions?.is_self ? '自分' : `${person.display_name}さん`;
  const commonEvents = !store.supportPhotos && (store.contextual || store.supportsEvents) && eventEditingEnabled;
  const supportsTimelineTargets = Boolean(store.submitTimelineTargets);
  const timelinePeople = draft ? [person,...people.filter(candidate => candidate.id!==person.id)]
    .filter(candidate => draft.personIds.includes(candidate.id)) : [];
  const selectedTimelines = timelinePeople.map(candidate => candidate.id)
    .filter(id => draft?.timelineTargets?.includes(id));
  const defaultTimelines = draft?.personIds.includes(person.id) ? [person.id] : [];
  const changeTimelineTargets = timelineTargets => setDraft(current=>({...current,timelineTargets}));
  const eventsById = new Map(timelineEvents.filter(item => item.factId).map(item => [item.factId,item]));
  const birthEvents = store.supportsBirth ? timelinePeople.filter(child => child.birth_year).map(child => {
    const parents = treeNeighbors(child.id,people,relations).parents.filter(({relation}) =>
      !relation.archived_at && relation.parentage_kind !== 'unconfirmed').map(({person}) => person);
    return {factId:'birth:'+child.id,birthPersonId:child.id,studioEditable:true,
      label:child.display_name+'さんの誕生', year:child.birth_year,month:child.birth_month,day:child.birth_day,
      timelineNames:[child,...parents].map(person=>person.display_name)};
  }) : [];
  for (const birth of birthEvents) eventsById.set(birth.factId,birth);
  for (const event of recentEvents) {
    if (!eventsById.has(event.factId)) eventsById.set(event.factId,event);
  }
  const recentEventIds = new Set(recentEvents.map(item => item.factId));
  const eventSearchTerms = eventSearch.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const eventChoice = commonEvents ? draft?.eventChoice : null;
  const usesEventDate = commonEvents && Boolean(eventChoice || record?.eventId);
  const linkedEvent = item => item?.eventId ? eventsById.get(item.eventId)
    || timelineEvents.find(event => event.mergedFactIds?.includes(item.eventId)) : null;
  const currentEvent = !eventChoice && linkedEvent(record);
  const displayDate = item => {
    const event = linkedEvent(item);
    return event?.year ? event : item;
  };
  const quickSave = draft?.mode === 'add' && !eventChoice && !draft.publication;
  const linkableEvents = [
    ...birthEvents,
    ...recentEvents.map(item => eventsById.get(item.factId)),
    ...[...eventsById.values()].filter(item=>!item.birthPersonId && !recentEventIds.has(item.factId)),
  ].filter(item => !store.studio || item.studioEditable);
  const matchingEvents = eventChoice?.mode === 'existing' ? linkableEvents.filter(item => {
    const searchable = `${item.label} ${dateLabel(item)}`.normalize('NFKC').toLowerCase();
    return item.factId === eventChoice.id || eventSearchTerms.every(term => searchable.includes(term));
  }) : [];
  useEffect(() => {
    if (eventChoice?.mode !== 'new') return;
    let active = true;
    const id = eventChoice.id;
    setEventScopeSettings(null);
    setEventScopeError(false);
    store.timelineSettings().then(settings => {
      if (!active) return;
      if (!settings) throw new Error('No timeline settings');
      setEventScopeSettings(settings);
      const groupIds = settings.groups.filter(group => group.can_select && settings.group_ids.includes(group.id)).map(group => group.id);
      setDraft(previous => previous?.eventChoice?.id === id ? {...previous,eventChoice:{
        ...previous.eventChoice,audience:{scope:settings.scope,groupIds},
      }} : previous);
    }).catch(() => { if (active) setEventScopeError(true); });
    return () => { active = false; };
  }, [eventChoice?.mode,eventChoice?.id,store]);
  const chosenEvent = eventChoice?.mode === 'existing' ? eventsById.get(eventChoice.id) : null;
  const chosenEventPeople = draft?.fromEvent && chosenEvent
    ? [...new Set(chosenEvent.relatedPersonIds || [])].filter(id => id !== person.id && people.some(candidate => candidate.id === id))
    : [];
  const newEvent = eventChoice?.mode === 'new' ? eventChoice : null;
  const publishingNewEvent = Boolean(newEvent?.show_in_timeline && (publicationActive || supportsTimelineTargets));
  const usesTimelineTargets = supportsTimelineTargets && Boolean(publishingNewEvent || (readOnly && draft?.publication));
  const showEventAudience = newEvent && (!publishingNewEvent || (!publicationActive && selectedTimelines.includes(person.id)));
  const needsEventScope = Boolean(showEventAudience && !newEvent.audience);
  const publicationEvent = publishingNewEvent ? {
    label:newEvent.label, detail:newEvent.detail, year:Number(newEvent.event_year) || null,
    month:Number(newEvent.event_month) || null, day:Number(newEvent.event_day) || null,
  } : chosenEvent?.pendingPublication ? {pending_request:chosenEvent.factId}
    : chosenEvent?.confirmed_publication ? {target_fact:chosenEvent.factId} : draft?.publication;
  const canSetTimeline = !store.supportPhotos && !publicationActive && (!commonEvents || Boolean(record?.timelinePersonId && !eventChoice)) && record && (!record.timelinePersonId || record.timelinePersonId === person.id);
  const selectedEvent = draft?.selectedEvent;
  const matchesSelectedEvent = Boolean(record && selectedEvent
    && (record.title || '').trim() === selectedEvent.title.trim()
    && ['year','month','day'].every(part => Number(record[part] || 0) === Number(selectedEvent[part] || 0)));
  const showOnTimeline = matchesSelectedEvent || (record?.showOnTimeline
    ?? (draft?.mode === 'individual' || record?.timelinePersonId === person.id));

  const records = [...new Map([...samples, ...(stored || [])].map(record => [record.id, record])).values()]
    .filter(record => record.personIds.includes(person.id))
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || (a.position || 0) - (b.position || 0));

  const eventGroups = new Map();
  const datedRecords = records.map(record => {
    const event = linkedEvent(record);
    const eventId = event?.factId || record.eventId;
    const entry = { record, event, eventId, date:event?.year ? event : record };
    if (eventId) {
      if (!eventGroups.has(eventId)) eventGroups.set(eventId, []);
      eventGroups.get(eventId).push(entry);
    }
    return entry;
  });
  const eventEntries = openEvent?.personId === person.id ? eventGroups.get(openEvent.id) : null;
  const eventGroup = eventEntries?.[0];
  const eventTitle = eventGroup?.event?.label || eventGroup?.record.title || '出来事';
  const visibleEvent = eventGroup && eventsById.get(eventGroup.eventId);
  const canAddToEvent = allowEdits && commonEvents && visibleEvent && (!store.studio || visibleEvent.studioEditable);
  const compact = compactView && !eventGroup;
  const overviewEntries = compact ? datedRecords : datedRecords.flatMap(entry => {
    const members = eventGroups.get(entry.eventId);
    if (!members) return [entry];
    if (members[0] !== entry) return [];
    return [{ ...entry, members, cover:members.find(item => item.record.kind === 'photo')?.record || entry.record }];
  });
  const entries = eventEntries || overviewEntries;
  const byDecade = groupByDecade && !eventGroup;
  if (byDecade) entries.sort(({date:a},{date:b}) => (Number(b.year) || 0)-(Number(a.year) || 0)
    || (Number(b.month) || 0)-(Number(a.month) || 0) || (Number(b.day) || 0)-(Number(a.day) || 0));
  const recordGroups = new Map();
  for (const entry of entries) {
    const decade = !byDecade ? '' : entry.date.year ? `${Math.floor(entry.date.year / 10) * 10}年代` : '年月未登録';
    if (!recordGroups.has(decade)) recordGroups.set(decade, []);
    recordGroups.get(decade).push(entry);
  }
  useEffect(() => {
    if (!openEvent || draft || reading) return;
    eventHeading.current?.focus({ preventScroll:true });
    eventHeading.current?.scrollIntoView({ block:'nearest' });
  }, [openEvent, draft, reading]);
  const backToRecordsLabel = eventGroup ? '出来事の写真・動画へ戻る' : '記録へ戻る';
  const bulkDetails = draft?.bulkDetails || {};

  const beginUpload = useCallback((files, initialPeople, event = null) => {
    if (!files.length) return;
    pendingSubmission.current = null;
    setError('');
    setNotice('');
    try {
      if (store.supportPhotos && files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type))) {
        throw new Error('代理編集ではJPEG・PNG・WebPの写真を選んでください。');
      }
      validateFamilyMediaFiles(files);
      const createdAt = new Date().toISOString();
      setDraft({
        mode:'add', personIds:initialPeople, sharing:pageScope && {scope:pageScope.scope,groupIds:pageScope.groupIds,individual:false},
        ...(event && {fromEvent:true,eventChoice:{mode:'existing',id:event.factId}}),
        records:files.map((file, position) => ({
          id:crypto.randomUUID(), file, kind:timelineAssetType(file), createdAt, position,
        })),
      });
    } catch (cause) { setError(cause.message); }
  }, [pageScope,store.supportPhotos]);

  useEffect(() => {
    if (!allowEdits || !stored || !initialUpload || consumedUpload.current === initialUpload || (initialUpload.funeral && !pageScope)) return;
    consumedUpload.current = initialUpload;
    if (initialUpload.funeral) {
      setDraft({mode:'add',funeral:true,records:[],personIds:[person.id],timelineTargets:[person.id],
        sharing:{scope:pageScope.scope,groupIds:pageScope.groupIds,individual:false},
        eventChoice:{mode:'new',id:crypto.randomUUID(),label:`${person.display_name}の告別式`.slice(0,120),show_in_timeline:true}});
    } else beginUpload(initialUpload.files, [person.id]);
  }, [stored, initialUpload, beginUpload, pageScope, person.id, person.display_name, allowEdits]);

  const addFuneralFiles = event => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    if (!files.length) return;
    try {
      if (store.supportPhotos && files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type))) {
        throw new Error('代理編集ではJPEG・PNG・WebPの写真を選んでください。');
      }
      validateFamilyMediaFiles(files);
      const createdAt = new Date().toISOString();
      const additions = files.map((file,position)=>({id:crypto.randomUUID(),file,kind:timelineAssetType(file),createdAt,position}));
      setDraft(current=>({...current,records:[...current.records,...additions]}));
      setError('');
    } catch (cause) { setError(cause.message); }
  };

  const toggleFuneralRecord = record => setDraft(current=>({...current,
    records:current.records.some(item=>item.id===record.id)
      ? current.records.filter(item=>item.id!==record.id) : [...current.records,record],
  }));

  const pick = (event, target = null) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    beginUpload(files, [person.id], target);
  };
  const recordEventLink = (item, onBeforeOpen) => {
    const id = linkedEvent(item)?.factId || item?.eventId;
    if (initialEditorId || eventGroup || !eventGroups.has(id)) return null;
    return <button className="frs-secondary" type="button" disabled={saving || openingCorrection}
      onClick={() => {
        onBeforeOpen?.();
        setReading(null);
        setDraft(null);
        setError('');
        setNotice('');
        setOpenEvent({id,personId:person.id});
      }}>出来事を開く</button>;
  };

  const edit = async record => {
    pendingSubmission.current = null;
    setError('');
    setNotice('');
    setPublicationStatus(null);
    if (!allowEdits || record.canEdit === false) {
      setDraft({mode:'read',personIds:record.personIds,record});
      return;
    }
    setSaving(true);
    try {
      const editable = store.forEdit ? await store.forEdit(record) : record;
      setDraft({ mode:'edit', personIds:editable.personIds, record:editable, sharing:editable.sharing });
    } catch {
      setError('記録を開けませんでした。もう一度お試しください。');
    } finally { setSaving(false); }
  };

  const unlinkRecord = async record => {
    if (!window.confirm('自分との関連づけを解除しますか？')) return;
    try {
      await store.unlinkSelf(record.id);
      setStored(await store.load());
      setDraft(null);
      setNotice('自分との関連づけを解除しました。');
    } catch (cause) {
      setError(cause.message || '関連づけを解除できませんでした。');
    }
  };

  const removeRecord = async () => {
    if (saving || draft?.mode!=='edit' || !store.remove) return;
    if (!window.confirm('この記録を削除しますか？ 添付先のすべての年表からも写真・動画が外れます。BOOKに添えた写真はBOOK側に残ります。')) return;
    setError('');setSaving(true);
    try {
      await store.remove(draft.record.id);
      onTimelineChanged?.();
      setStored(rows=>(rows||[]).filter(row=>row.id!==draft.record.id));
      setDraft(null);
      setNotice('記録を削除しました。');
      onEditorDone?.();
    } catch {setError('記録を削除できませんでした。もう一度お試しください。');}
    finally {setSaving(false);}
  };
  const savePageScope = async () => {
    const broadens = pageDraft.scope==='tree' && pageScope.scope!=='tree'
      || pageDraft.scope==='group' && (pageScope.scope==='private'
        || (pageScope.scope==='group' && pageDraft.groupIds.some(id=>!pageScope.groupIds.includes(id))));
    if (broadens && !window.confirm('この人物ページにある記録の表示範囲が広がります。写真・動画自体の共有範囲までが上限です。続けますか？')) return;
    setSaving(true);
    setError('');
    try {
      await store.saveSettings(pageDraft);
      setPageDraft(null);
      const [rows,settings] = await Promise.all([store.load(),store.settings()]);
      setStored(rows);
      setPageScope(settings);
    } catch { setError('記録の基本共有範囲を更新できませんでした。画面を開き直してご確認ください。'); }
    finally { setSaving(false); }
  };

  const beginIndividual = () => setDraft(current => ({
    ...current, mode:'individual', index:0, record:{...current.records[0],...current.bulkDetails}, savedCount:0,
  }));

  const finishIndividualItem = savedCount => {
    const index = draft.index + 1;
    if (index < draft.records.length) {
      setDraft({
        ...draft, index, record:{...draft.records[index],...draft.bulkDetails}, savedCount,
        sharing:pageScope && {scope:pageScope.scope, groupIds:pageScope.groupIds, individual:false},
        sharingChanged:false, eventTitleShortened:false, selectedEvent:null,
        eventChoice:draft.fromEvent ? draft.eventChoice : null, publication:null,
      });
      return;
    }
    setNotice(savedCount ? `${savedCount}件を保存しました。` : '保存せずに終了しました。');
    setDraft(null);
  };

  const skipIndividualItem = () => {
    if (draft.mode !== 'individual' || saving || openingCorrection || correctionFile) return;
    setError('');
    finishIndividualItem(draft.savedCount);
  };

  const changeDetails = patch => setDraft(current => ({ ...current, record:{ ...current.record, ...patch } }));
  const useTimelineEvent = id => {
    const event = timelineEvents.find(item => item.id === id);
    if (!event) return;
    const { year, month, day } = event;
    const title = Array.from(event.label);
    const selectedEvent = {
      title:title.slice(0,recordTitleLimit).join(''),
      year:year || '', month:year && month || '', day:year && month && day || '',
    };
    setDraft(current => ({
      ...current, dateSelection:(current.dateSelection || 0) + 1, selectedEvent,
      eventTitleShortened:title.length > recordTitleLimit,
      record:{ ...current.record, ...selectedEvent },
    }));
  };

  const openCorrection = async () => {
    setOpeningCorrection(true);
    setError('');
    try {
      setCorrectionFile(draft.record.file || await store.loadOriginal(draft.record));
    } catch {
      setError('元の写真を読み込めませんでした。もう一度お試しください。');
    } finally {
      setOpeningCorrection(false);
    }
  };

  const save = async event => {
    event.preventDefault();
    if ((draft.funeral && (!draft.records.length || !pageScope)) || !draft.personIds.length || saving || needsEventScope || (readOnly && !publicationEvent)
      || (usesTimelineTargets && (!selectedTimelines.length || (publicationActive && timelineStatus !== 'available')))
      || (publicationEvent && !usesTimelineTargets && (!publicationActive || timelineStatus !== 'available'))) return;
    if (publicationEvent && draft.mode === 'add' && draft.records.length > TIMELINE_ATTACHMENT_LIMIT) {
      setError(timelineAttachmentLimitMessage);
      return;
    }
    if (publicationEvent && (!draft.personIds.includes(person.id)
      || (!chosenEvent && (!publicationEvent.label?.trim() || !publicationEvent.year)))) {
      setError('年表に掲載する人物との関連づけ、出来事名、年を確認してください。');
      return;
    }
    const displayOnTimeline = hasTimelineDate && showOnTimeline;
    if (eventChoice && (!draft.personIds.includes(person.id) || (newEvent && (
      !newEvent.label?.trim() || (newEvent.show_in_timeline && !Number(newEvent.event_year))
      || (showEventAudience && (!newEvent.audience
        || (newEvent.audience.scope==='group' && !newEvent.audience.groupIds.length)))))
      || (eventChoice.mode === 'existing' && !chosenEvent))) {
      setError('出来事と関連する人物を確認してください。年表に表示する場合は年も入力してください。');
      return;
    }
    const eventBundle = publicationEvent ? null : newEvent ? {
      mode:'new',id:newEvent.id,label:newEvent.label,detail:newEvent.detail,
      year:Number(newEvent.event_year) || null,month:Number(newEvent.event_month) || null,
      day:Number(newEvent.event_day) || null,show:newEvent.show_in_timeline,audience:newEvent.audience,
    } : chosenEvent?.birthPersonId ? {mode:'birth',birthPersonId:chosenEvent.birthPersonId} : eventChoice;
    if (canSetTimeline && displayOnTimeline && !draft.personIds.includes(person.id)) {
      setError('年表に表示するには、このページの人物を「関連する人物」に追加してください。');
      return;
    }
    const changed = draft.sharingChanged;
    if (draft.mode==='edit' && changed && !window.confirm('この写真・動画自体の共有範囲を変更します。紐づいているすべての人物ページに反映されます。保存しますか？')) return;
    const saveSharing = draft.mode==='edit' && !changed ? undefined : draft.sharing;
    setError('');
    setSaving(true);
    try {
      const updates = draft.mode === 'add'
        ? draft.records.filter(record=>!draft.funeral || !record.existing).map(record => ({ ...record, ...bulkDetails, personIds:draft.personIds }))
        : [{ ...draft.record, personIds:draft.personIds, title:(draft.record.title || '').trim(), memo:(draft.record.memo || '').trim() }];
      let saved = readOnly ? [draft.record] : pendingSubmission.current?.records;
      if (!saved) {
        saved = updates.length ? await store.save(updates.map(item => ({
          ...item, saveSharing, showOnTimeline:undefined,
          ...(canSetTimeline && {
            displayOnTimeline,
            timelinePersonId:displayOnTimeline ? person.id : null,
          }),
        })), eventBundle) : [];
        if (draft.funeral) {
          for (const existing of draft.records.filter(item=>item.existing)) {
            const editable = await store.forEdit(existing);
            const personIds = [...new Set([...editable.personIds,...draft.personIds])];
            if (eventBundle || personIds.length !== editable.personIds.length) {
              const [updated] = await store.save([{...editable,personIds}],eventBundle);
              saved.push(updated);
            } else saved.push(editable);
          }
        }
      }
      let publicationStatus=null;
      let outcomes=null;
      if (usesTimelineTargets) {
        const ids=pendingSubmission.current?.ids || new Map();
        const targets=selectedTimelines.map(person_id=>{
          if (!ids.has(person_id)) ids.set(person_id,(person_id===person.id && newEvent?.id) || crypto.randomUUID());
          return {person_id,id:ids.get(person_id)};
        });
        pendingSubmission.current={ids,records:saved};
        outcomes=await store.submitTimelineTargets(targets,{...publicationEvent,
          ...(showEventAudience && {audience:newEvent.audience})},saved.map(item=>item.id));
        publicationStatus=outcomes[person.id];
      } else if (publicationEvent) {
        const submission=pendingSubmission.current?.id || newEvent?.id || crypto.randomUUID();
        pendingSubmission.current={id:submission,records:saved};
        publicationStatus=await store.submitTimeline(submission,publicationEvent,saved.map(item=>item.id));
      }
      if (newEvent && (!usesTimelineTargets || publicationStatus)) {
        const event = {
          factId:newEvent.id, label:newEvent.label.trim(), year:Number(newEvent.event_year) || null,
          month:Number(newEvent.event_month) || null, day:Number(newEvent.event_day) || null,
          showInTimeline:Boolean(newEvent.show_in_timeline), confirmed_publication:publicationActive && publicationStatus==='published',
          pendingPublication:publicationStatus==='pending',studioEditable:store.studio,
        };
        setRecentEvents(current=>[event,...current.filter(item=>item.factId!==event.factId)]);
      }
      pendingSubmission.current=null;
      onTimelineChanged?.();
      if (store.contextual) {
        try { setStored(await store.load()); }
        catch { setError('記録は保存しました。一覧を表示するには画面を開き直してください。'); }
      } else setStored(previous => [...previous.filter(record => !saved.some(update => update.id === record.id)), ...saved]);
      if (draft.mode === 'individual') {
        finishIndividualItem(draft.savedCount + 1);
        return;
      }
      onEditorDone?.();
      const results=Object.values(outcomes || {});
      const published=results.filter(status=>status==='published').length;
      const pending=results.filter(status=>status==='pending').length;
      setNotice(results.length>1 ? [published && `${published}人の年表に掲載しました。`,
        pending && `${pending}人に掲載リクエストを送りました。`].filter(Boolean).join(' ')
        : published || publicationStatus==='published' ? '年表に掲載しました。' :
        pending || publicationStatus==='pending' ? '年表の掲載リクエストを送りました。' :
        draft.mode === 'edit' ? '記録を更新しました。' : `${draft.records.length}件を保存しました。`);
      setDraft(null);
    } catch (cause) {
      if (cause.code==='40001' && store.contextual) {
        const latest = await store.settings().catch(()=>null);
        if (latest) {
          setPageScope(latest);
          setDraft(current=>({ ...current, sharing:{scope:latest.scope,groupIds:latest.groupIds,individual:false} }));
        }
        setError('登録元の共有範囲が変わりました。表示された範囲を確認して、もう一度保存してください。');
      } else setError(cause.message === 'timeline_attachment_limit' ? timelineAttachmentLimitMessage
        : cause.message === familyStorageFullMessage ? familyStorageFullMessage
        : usesTimelineTargets && pendingSubmission.current
          ? '記録は保存しましたが、年表への掲載を確認できませんでした。選択した年表を確認し、もう一度お試しください。'
          : '記録を保存できませんでした。選んだ内容はこの画面に残っています。もう一度お試しください。');
    }
    finally { setSaving(false); }
  };

  const viewerRecords = viewer && !draft
    ? entries.filter(entry => !entry.members).map(entry => entry.record) : null;
  const openViewer = (record,trigger,play = false) => setViewer({id:record.id,trigger,play});
  const canEditRecord = item => allowEdits && item.canEdit !== false;
  const recordName = item => item.title || (item.kind === 'video' ? '記録の動画' : '記録の写真');
  const relatedNames = item => store.studio && item?.personIds?.length > 0 &&
    <p className="frs-help">関連する人物　{people.filter(p=>item.personIds.includes(p.id)).map(p=>p.display_name).join('、')}</p>;
  return <section className="frs" aria-label="人物の記録">
    {store === previewStore && <p className="frs-preview-note">プレビュー · 選んだファイルはこのブラウザーに保存されます</p>}
    {viewerRecords?.some(item => item.id === viewer.id) && <FamilyTimelineViewer
      photos={viewerRecords} initialPhotoId={viewer.id} returnFocus={viewer.trigger}
      itemTitle={recordName} returnLabel={backToRecordsLabel} onClose={() => setViewer(null)}
      renderActions={(item,close) => canEditRecord(item) && <button type="button" onClick={() => {
        close();
        void edit(item);
      }}>編集</button>}
      renderMedia={(item,close,initial) => <>
        <div className="fp-timeline-viewer-media frs-viewer-record-media">
          <RecordMedia mediaCache={store.mediaCache} mediaScope={person.id} record={item} loadMedia={store.loadMedia}
            openVideo={store.openVideo} onViewed={store.measureOpen} full showPoster autoPlay={initial && viewer.play}/>
        </div>
        <footer>
          {dateLabel(displayDate(item)) && <span>{dateLabel(displayDate(item))}</span>}
          {item.memo && <p>{item.memo}</p>}
          {relatedNames(item)}
          {recordEventLink(item,close)}
          {allowEdits && !canEditRecord(item) && publicationActive && <button type="button" className="frs-secondary"
            onClick={() => {close(); void edit(item);}}>年表への掲載を確認する</button>}
        </footer>
      </>}/>}
    {reading ? <section className="frs-editor">
      {!initialEditorId && <button type="button" className="frs-back" onClick={() => setReading(null)}><ChevronLeft size={18} aria-hidden="true"/>{backToRecordsLabel}</button>}
      <h2>{reading.title || (reading.kind==='video' ? '記録の動画' : '記録の写真')}</h2>
      <div className="frs-media frs-full"><RecordMedia mediaCache={store.mediaCache} mediaScope={person.id} record={reading} loadMedia={store.loadMedia} openVideo={store.openVideo} full onViewed={store.measureOpen}/></div>
      {reading.memo && <p>{reading.memo}</p>}
      {relatedNames(reading)}
      {allowEdits && reading.canEdit !== false && <button type="button" className="frs-secondary" onClick={() => {
        setReading(null);
        void edit(reading);
      }}>写真・動画を編集する</button>}
      {recordEventLink(reading)}
      <p className="frs-help">{dateLabel(displayDate(reading))}</p>
    </section> : draft ? <FamilyRecordEditor onSubmit={save}>
      {!initialEditorId && <button className="frs-back" type="button" disabled={saving || openingCorrection} onClick={() => {
        if (draft.mode === 'individual' && !window.confirm('保存していない残りのファイルを取りやめて、記録へ戻りますか？')) return;
        pendingSubmission.current = null;
        setDraft(null);
        setError('');
      }}>
        <ChevronLeft size={18} aria-hidden="true"/>{backToRecordsLabel}
      </button>}
      <h2 ref={editorHeading} tabIndex={-1}>{draft.funeral ? '告別式などの出来事を登録' : draft.mode === 'add' ? draft.fromEvent ? '出来事に追加' : `${draft.records.length}件を追加`
        : draft.mode === 'individual' ? `${draft.index + 1} / ${draft.records.length}件目`
          : readOnly ? draft.record.title || '記録' : '記録を編集'}</h2>
      {draft.fromEvent && (chosenEvent ? <p className="frs-help">{chosenEvent.label}</p>
        : <p className="fp-error" role="alert">追加先の出来事を確認できません。記録に戻って開き直してください。</p>)}
      {draft.funeral && <div className="frs-metadata">
        <label className="frs-secondary frs-file"><ImagePlus size={19} aria-hidden="true"/>写真・動画を選ぶ
          <input type="file" accept={store.supportPhotos?'image/jpeg,image/png,image/webp':timelinePhotoAccept} multiple aria-label="写真・動画を選ぶ"
            disabled={saving || Boolean(pendingSubmission.current)} onChange={addFuneralFiles}/>
        </label>
        {records.some(item=>item.canEdit) && <details className="frs-sharing-details">
          <summary>記録から選ぶ</summary>
          {records.filter(item=>item.canEdit).map(item=><label className="frs-timeline-option" key={item.id}>
            <input type="checkbox" checked={draft.records.some(record=>record.id===item.id)}
              disabled={saving || Boolean(pendingSubmission.current)} onChange={()=>toggleFuneralRecord(item)}/>
            {item.title || item.memo || (item.kind==='video' ? 'タイトルのない動画' : 'タイトルのない写真')}
            {dateLabel(item) && ` · ${dateLabel(item)}`}
          </label>)}
        </details>}
        {draft.records.length > 0 && <p className="frs-help">{draft.records.length}件を選択中</p>}
      </div>}
      {draft.mode === 'add' ? <ul className="frs-draft-media" aria-label="選んだ写真・動画">
        {draft.records.slice(0,6).map(record => <li key={record.id} className="frs-media"><RecordMedia mediaCache={store.mediaCache} mediaScope={person.id} record={record}
          loadMedia={store.loadMedia} openVideo={store.openVideo}/>
          {draft.funeral && !record.existing && <button className="frs-secondary" type="button"
            aria-label={`選んだ${record.kind==='video' ? '動画' : '写真'}を外す`}
            disabled={saving || Boolean(pendingSubmission.current)} onClick={()=>toggleFuneralRecord(record)}>外す</button>}
        </li>)}
        {draft.records.length > 6 && <li className="frs-more-media">ほか{draft.records.length - 6}件</li>}
      </ul> : <div className="frs-media frs-full"><RecordMedia mediaCache={store.mediaCache} mediaScope={person.id} key={draft.record.id} record={draft.record} loadMedia={store.loadMedia} openVideo={store.openVideo} full onViewed={draft.mode === 'edit' ? store.measureOpen : undefined}/></div>}
      {!readOnly && !store.supportPhotos && draft.record?.kind === 'photo' && (draft.record.file || store.loadOriginal) && <button className="frs-secondary" type="button"
        disabled={saving || openingCorrection} onClick={openCorrection}><Crop size={17} aria-hidden="true"/>トリミング・補正</button>}
      {readOnly && relatedNames(draft.record)}
      {readOnly && draft.record.memo && <p>{draft.record.memo}</p>}
      {(draft.mode === 'edit' || readOnly) && recordEventLink(draft.record)}
      {!readOnly && <RelatedPeoplePicker key={draft.record?.id || 'batch'} center={person} people={people}
        relations={relations} groups={groups} compact requiredId={draft.fromEvent || store.studio ? person.id : undefined}
        selected={draft.personIds} disabled={saving} onChange={personIds => setDraft(current => ({ ...current, personIds,
          timelineTargets:current.timelineTargets?.filter(id=>personIds.includes(id)),
        }))}/>}
      {chosenEventPeople.length > 0 && <button className="frs-secondary" type="button"
        disabled={saving || chosenEventPeople.every(id=>draft.personIds.includes(id))}
        onClick={() => setDraft(current=>({...current,personIds:[...new Set([...current.personIds,...chosenEventPeople])]}))}>
        出来事の関連人物をまとめて追加
      </button>}
      {readOnly && publicationActive && timelineStatus === 'published' && <p className="frs-help">年表に掲載済み</p>}
      {readOnly && publicationActive && timelineStatus === 'pending' && <p className="frs-help">年表への掲載を申請中</p>}
      {readOnly && publicationActive && timelineStatus === 'unavailable' && <p className="frs-help" role="status">年表の掲載状況を確認できませんでした。</p>}
      {readOnly && publicationActive && timelineStatus === 'available' && <fieldset className="frs-metadata" disabled={saving}>
        <FamilyRecordTimelineTargets enabled={Boolean(draft.publication)} people={timelinePeople} selected={selectedTimelines}
          onChange={changeTimelineTargets} onToggle={enabled=>{
            const publication=enabled ? {label:draft.record?.title || '',detail:draft.record?.memo || '',
              year:draft.record?.year || '',month:draft.record?.month || '',day:draft.record?.day || ''} : null;
            setDraft(current=>({...current,publication,timelineTargets:enabled ? defaultTimelines : [],
              eventChoice:publication ? null : current.eventChoice}));
          }}/>
        {draft.publication && <>
          <p>{publicationOptions.can_publish ? '保存すると年表に掲載されます。' : '記録は先に保存され、年表への掲載をリクエストします。'}</p>
          <p>掲載が決まると、写真・動画と出来事は{publicationTarget}自身の記録として保存されます。</p>
          <FamilyRecordMetadata value={{title:draft.publication.label,memo:draft.publication.detail,year:draft.publication.year,
            month:draft.publication.month,day:draft.publication.day}}
            onChange={({title,memo,...dates})=>setDraft(current=>({...current,publication:{...current.publication,
              ...dates,...(title!==undefined && {label:title}),...(memo!==undefined && {detail:memo})}}))}
            titleLabel="年表の出来事名" titleLimit={100} hasRequiredTitle requireYear/>
        </>}
      </fieldset>}
      {!readOnly && commonEvents && (!draft.fromEvent || publicationEvent) && <fieldset className="frs-metadata" disabled={saving}>
        <legend>出来事への追加</legend>
        {timelineStatus === 'published' ? <p className="frs-help">年表に掲載済み</p>
          : timelineStatus === 'pending' ? <p className="frs-help">年表への掲載を申請中</p>
          : !draft.funeral && !draft.fromEvent && <label>出来事<select value={eventChoice?.mode || ''} onChange={event => {
          const mode = event.target.value;
          setEventSearch('');
          setDraft(current => ({...current,timelineTargets:[],eventChoice:mode === 'new'
            ? {mode,id:crypto.randomUUID(),label:current.record?.title || current.bulkDetails?.title || '',show_in_timeline:false}
            : mode === 'existing' ? {mode,id:''} : null}));
        }}>
          <option value="">{draft.record?.eventId ? '現在の出来事との紐づきを維持' : '出来事に紐づけない'}</option>
          <option value="new">新しい出来事を作る</option>
          <option value="existing">既存の出来事に追加</option>
        </select></label>}
        {currentEvent && <p className="frs-help">{[currentEvent.label,dateLabel(currentEvent)].filter(Boolean).join('　')}</p>}
        {!draft.fromEvent && eventChoice?.mode === 'existing' && (linkableEvents.length === 0
          ? <p role="status" className="frs-help">選べる出来事がありません。「新しい出来事を作る」から登録できます。</p>
          : <>
          <label>出来事を検索<input type="search" placeholder="出来事名や年" value={eventSearch}
            onChange={event => setEventSearch(event.target.value)}/></label>
          <label>追加する出来事<select required value={eventChoice.id} onChange={event => {
            const id = event.target.value;
            setDraft(current => ({...current,eventChoice:{mode:'existing',id}}));
          }}>
            <option value="">出来事を選ぶ</option>
            {matchingEvents.map(item => <option key={item.factId} value={item.factId}>
              {[recentEventIds.has(item.factId) && '今回追加',item.label,dateLabel(item),item.pendingPublication ? '申請中' : item.showInTimeline === false && '年表に未掲載'].filter(Boolean).join('　')}
            </option>)}
          </select></label>
          {matchingEvents.length === 0 && <p role="status" className="frs-help">検索に一致する出来事がありません。</p>}
        </>)}
        {chosenEvent?.birthPersonId && <p className="frs-help">
          表示する年表 {chosenEvent.timelineNames.map(name=>name+'さん').join('、')}。写真・動画には記録の共有範囲が適用されます。
        </p>}
        {newEvent && <>
          <FamilyEventFields value={newEvent} requireYear={newEvent.show_in_timeline}
            onChange={values => setDraft(current => ({...current,eventChoice:{...current.eventChoice,...values}}))}
            onShow={supportsTimelineTargets ? undefined
              : show_in_timeline => setDraft(current => ({...current,eventChoice:{...current.eventChoice,show_in_timeline}}))}/>
          {supportsTimelineTargets && <FamilyRecordTimelineTargets enabled={newEvent.show_in_timeline} people={timelinePeople}
            selected={selectedTimelines} onChange={changeTimelineTargets}
            onToggle={show_in_timeline=>setDraft(current=>({...current,timelineTargets:show_in_timeline ? defaultTimelines : [],
              eventChoice:{...current.eventChoice,show_in_timeline}}))}/>}
        </>}
        {usesTimelineTargets && publicationActive && <p className="frs-help">年表ごとの権限に応じて、そのまま掲載するか、掲載リクエストを送ります。</p>}
        {!usesTimelineTargets && publicationActive && publicationEvent && <p className="frs-help">
          {publicationOptions?.can_publish && !chosenEvent?.pendingPublication
            ? '保存すると、写真・動画が年表の同じ出来事にまとまります。'
            : '写真・動画を同じ出来事の掲載リクエストに添えます。'}
        </p>}
        {needsEventScope && (eventScopeError
          ? <p role="alert">年表の基本共有範囲を読み込めませんでした。出来事の作成を選び直してください。</p>
          : <p className="frs-help" role="status">出来事の共有範囲を確認しています。</p>)}
        {showEventAudience && !store.studio && eventChoice.audience && eventScopeSettings && <details className="frs-sharing-details">
          <summary><RecordScopeIcon scope={eventChoice.audience.scope}/>出来事の共有範囲 · {recordScopeLabels[eventChoice.audience.scope]}</summary>
          <FamilyRecordSharing label="出来事の共有範囲" help="初期値はこの人物ページの年表の設定です。非公開を除き、関連する本人もこの出来事を見られます。"
            value={eventChoice.audience} groups={eventScopeSettings.groups}
            onChange={audience => setDraft(current => ({...current,eventChoice:{...current.eventChoice,audience}}))} saving={saving}/>
          {eventChoice.audience.scope==='group' && !eventChoice.audience.groupIds.length &&
            <p className="frs-help">共有先として選べる家族グループがありません。共有範囲を選び直してください。</p>}
        </details>}
      </fieldset>}
      {!readOnly && <FamilyRecordMetadata value={draft.record || bulkDetails}
        onChange={draft.record ? changeDetails : patch => setDraft(current=>({...current,
          bulkDetails:{...current.bulkDetails,...patch},
        }))} disabled={saving}
        titleLabel={commonEvents ? '写真・動画のタイトル（任意）' : '出来事名（任意）'}
        captionLabel={draft.mode==='add' && draft.records.length>1 ? 'キャプション（選んだ写真・動画に共通・任意）' : undefined}
        showDate={!usesEventDate}
        dateLabel={commonEvents ? 'いつ頃（任意）' : undefined}
        dateKey={`${draft.record?.id || 'bulk'}:${draft.dateSelection || 0}`}
        afterTitle={draft.record && !commonEvents && !store.supportPhotos && timelineEvents.length > 0 && <label className="frs-event-picker">
          <select aria-label="出来事名と日付を選ぶ" value="" onChange={event => useTimelineEvent(event.target.value)}>
            <option value="" disabled>出来事名と日付を選ぶ</option>
            {timelineEvents.map(event => <option key={event.id} value={event.id}>
              {[dateLabel(event), event.label].filter(Boolean).join('　')}
            </option>)}
          </select>
          <small>選んだ出来事名と日付は、この記録の共有範囲で表示されます。</small>
          {draft.eventTitleShortened && <small>年表の出来事名が長いため、先頭の100文字を入力しました。</small>}
        </label>}
        afterDate={<>
        {canSetTimeline && (hasTimelineDate || matchesSelectedEvent) && <label className="frs-timeline-option">
          <input type="checkbox" checked={showOnTimeline} disabled={matchesSelectedEvent}
            onChange={event => changeDetails({showOnTimeline:event.target.checked})}/>
          年表に表示する
        </label>}
        {canSetTimeline && matchesSelectedEvent && !hasTimelineDate && <small className="frs-help">
          この写真・動画を年表にも表示するには、年の入力が必要です。
        </small>}
        </>}/>}
      {draft.sharing && !store.studio && <p className="frs-help">非公開を除き、家系図に参加している関連人物の本人も、この写真・動画を見られます。</p>}
      {draft.sharing && !store.studio && <details className="frs-sharing-details">
        <summary><RecordScopeIcon scope={draft.sharing.scope}/> {draft.mode==='edit' ? '写真・動画の共有範囲' : '保存時の共有範囲'} · {recordScopeLabels[draft.sharing.scope]}</summary>
        <FamilyRecordSharing label="写真・動画自体の共有範囲" value={draft.sharing} groups={pageScope?.groups || groups}
          help={draft.mode==='edit' ? '変更は、紐づいているすべての人物ページに反映されます。'
            : '初期候補は登録元の人物ページの設定です。写真・動画ごとに変更できます。'}
          onChange={sharing => setDraft(current=>({ ...current, sharing:{...sharing,individual:true},sharingChanged:true }))}
          saving={saving}/>
      </details>}
      {!readOnly && publicationActive && <p className="frs-help">関連づけた人物の「記録」にも、共有範囲に応じて表示されます。</p>}
      {!draft.personIds.length && <p className="frs-help">関連する人物を1人以上選んでください。</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {draft.mode === 'individual' && <button className="frs-secondary frs-skip" type="button"
        disabled={saving || openingCorrection || Boolean(correctionFile)} onClick={skipIndividualItem}>
        {draft.record.kind === 'video' ? 'この動画は' : 'この1枚は'}保存せず{draft.index + 1 < draft.records.length ? '次へ' : '終了'}
      </button>}
      <div className={`frs-save-actions${quickSave ? ' frs-save-actions-quick' : ''}`}>
        {(!readOnly || draft.publication) && <div className="frs-save-primary">
          <button className="frs-primary" type="submit" aria-describedby={quickSave ? 'frs-quick-save-note' : undefined} disabled={saving || openingCorrection || !draft.personIds.length || needsEventScope
            || (draft.funeral && (!draft.records.length || !pageScope))
            || (usesTimelineTargets && selectedTimelines.length===0)
            || (eventChoice?.mode === 'existing' && !eventsById.has(eventChoice.id)) || (draft.sharing?.scope==='group' && !draft.sharing.groupIds.length)}>
            {saving ? '保存しています…' : draft.funeral ? '出来事を保存する' : draft.mode === 'add' ? `${draft.records.length}件を${eventChoice ? '出来事に追加して' : 'そのまま'}保存`
              : draft.mode === 'individual' ? draft.index + 1 < draft.records.length ? '保存して次へ' : '保存して完了'
              : readOnly ? publicationOptions.can_publish ? '年表に掲載する' : '掲載リクエストを送る' : '変更を保存する'}
          </button>
          {quickSave && <small id="frs-quick-save-note">詳細はあとから設定できます。</small>}
        </div>}
        {readOnly && publicationOptions?.is_self && store.unlinkSelf && <button type="button" className="frs-secondary"
          onClick={()=>unlinkRecord(record)}>自分との関連づけを解除</button>}
        {draft.mode==='edit' && store.remove && <button type="button" className="frs-secondary"
          disabled={saving} onClick={removeRecord}>記録を削除する</button>}
        {draft.mode === 'add' && !draft.funeral && <button className="frs-secondary" type="button" disabled={!draft.personIds.length || saving}
          onClick={beginIndividual}>1件ずつ整える</button>}
      </div>
      <PhotoCorrectionFlow open={Boolean(correctionFile)} initialFile={correctionFile} answerGutters awaitCompletion
        title="記録の写真を調整" onClose={() => setCorrectionFile(null)}
        onComplete={file => { validateFamilyMediaFiles([file]); changeDetails({adjustedFile:file}); }}/>
    </FamilyRecordEditor> : initialEditorId ? <p role={error ? 'alert' : 'status'}>{error || '記録を読み込んでいます…'}</p> : <>
      {eventGroup ? <>
        <button type="button" className="frs-back" onClick={() => setOpenEvent(null)}>
          <ChevronLeft size={18} aria-hidden="true"/>記録へ戻る
        </button>
        <div className="frs-toolbar"><h2 ref={eventHeading} tabIndex={-1}>{eventTitle}</h2></div>
        <p className="frs-help">{[dateLabel(eventGroup.date), `${eventEntries.length}件`].filter(Boolean).join(' · ')}</p>
        {canAddToEvent && <label className="frs-primary frs-file frs-event-add"><ImagePlus size={19} aria-hidden="true"/>{store.supportPhotos?'写真を追加':'写真・動画を追加'}
          <input type="file" accept={store.supportPhotos?'image/jpeg,image/png,image/webp':timelinePhotoAccept} multiple onChange={event => pick(event,visibleEvent)}
            disabled={!stored || saving || (store.contextual && !pageScope)}
            aria-label="この出来事に写真・動画を追加"/>
        </label>}
      </> : <><div className="frs-toolbar">
        <div className="frs-heading">
          <h2>記録</h2>
          {store.studio && !store.supportPhotos && <span className="frs-studio-scope">
            <span aria-hidden="true"><RecordScopeIcon scope="private" size={16}/></span>引き渡し前・非公開
          </span>}
          {allowEdits && pageScope && !store.studio && <button type="button" className="frs-scope-button"
            aria-label={`記録の基本共有範囲 · ${recordScopeLabels[pageScope.scope]}`}
            onClick={() => setPageDraft(pageDraft ? null : pageScope)}><RecordScopeIcon scope={pageScope.scope}/></button>}
        </div>
        {allowEdits && <label className="frs-primary frs-file"><ImagePlus size={19} aria-hidden="true"/>{store.supportPhotos?'写真を追加':'写真・動画を追加'}
          <input type="file" accept={store.supportPhotos?'image/jpeg,image/png,image/webp':timelinePhotoAccept} multiple onChange={event => pick(event)} disabled={!stored || saving || (store.contextual && !pageScope)}
            aria-label="写真・動画を追加"/>
        </label>}
      </div>
      {pageDraft && <FamilyRecordSharing label="この人物ページの基本共有範囲"
        scopeLegend={null}
        value={pageDraft} onChange={setPageDraft} groups={pageScope.groups} canEdit={pageScope.canEdit}
        onSave={savePageScope} onClose={() => setPageDraft(null)} saving={saving}/>}
      {allowEdits && <p className="frs-help">年代やメモは、あとから追加できます。</p>}</>}
      {pageScopeError && !pageScope && <p className="frs-help" role="status">
        記録の共有設定を確認できませんでした。<button type="button" onClick={()=>setReload(reload+1)}>もう一度読み込む</button>
      </p>}
      {notice && <p className="frs-notice" role="status">{notice}</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {!stored && (error ? <button type="button" className="frs-secondary" onClick={()=>setReload(reload+1)}>もう一度読み込む</button>
        : <p className="frs-help" role="status">記録を読み込んでいます…</p>)}
      {records.length > 0 ? <>
        {!eventGroup && <div className="frs-view-controls">
          <div className="frs-view-options" role="group" aria-label="記録の表示">
            <button type="button" className="frs-secondary" aria-pressed={!compactView} onClick={()=>setCompactView(false)}>標準</button>
            <button type="button" className="frs-secondary" aria-pressed={compactView} onClick={()=>setCompactView(true)}>コンパクト</button>
          </div>
          <label><input type="checkbox" checked={groupByDecade} onChange={event => setGroupByDecade(event.target.checked)}/>年代でまとめる</label>
        </div>}
        <div className="frs-record-groups">
        {[...recordGroups].map(([decade, entries]) => <section className="frs-record-group" key={decade} aria-label={decade || undefined}>
        {decade && <h3>{decade} <small>{entries.reduce((count, entry) => count + (entry.members?.length || 1), 0)}件</small></h3>}
        <ul className={`frs-grid frs-shelf-grid${eventGroup ? '' : ' frs-shelf-overview'}${compact ? ' frs-grid-compact' : ''}`}>
        {entries.map(({record,event,eventId,date,members,cover}, index) => {
          const label = members ? event?.label || record.title || '出来事' : record.title || event?.label;
          const dateText = dateLabel(date);
          const count = members?.length;
          const mediaLabel = label || `未整理の${record.kind === 'video' ? '動画' : '写真'} ${index + 1}`;
          const canPlay = !members && record.kind === 'video';
          return <li key={members ? `event:${eventId}` : record.id}>
          <button type="button" className="frs-tile" aria-haspopup={members ? undefined : 'dialog'}
            onClick={click => members ? setOpenEvent({id:eventId,personId:person.id}) : openViewer(record,click.currentTarget)}
            disabled={!stored || saving}
            aria-label={count ? `${label}、${count}件の写真・動画を開く`
              : `${mediaLabel}を開く${record.individualScope ? '（個別設定・'+recordScopeLabels[record.individualScope]+'）' : ''}`}>
            <span className="frs-media">
              <RecordMedia mediaCache={store.mediaCache} mediaScope={person.id} record={cover || record} loadMedia={store.loadMedia}
                openVideo={store.openVideo} showPlayBadge={!canPlay}/>
              {count && <span className="frs-event-count" aria-hidden="true"><Images size={15}/>{count}件</span>}
            </span>
            <span className="frs-caption">
              {!members && record.individualScope && <span className="frs-item-scope" role="img"
                aria-label={`個別設定 · ${recordScopeLabels[record.individualScope]}`}><RecordScopeIcon scope={record.individualScope} size={15}/></span>}
              {(label || record.memo) && <strong>{label || record.memo}</strong>}
              {dateText ? <small>{dateText}</small> : !label && !record.memo && <small>未整理</small>}
            </span>
          </button>
          {canPlay && <span className="frs-play-overlay">
            <button type="button" className="frs-play" aria-haspopup="dialog" aria-label={mediaLabel+'を再生'}
              disabled={!stored || saving} onClick={click => openViewer(record,click.currentTarget,true)}>
              <Play size={18} fill="currentColor" aria-hidden="true"/>
            </button>
          </span>}
          {!members && !compact && publicationOptions?.is_self && record.canEdit===false && <button type="button" className="frs-secondary"
            onClick={()=>unlinkRecord(record)}>自分との関連づけを解除</button>}
          </li>;
        })}
      </ul></section>)}
      </div></> : stored && <p className="frs-empty">この人物に関連する記録はまだありません。</p>}
    </>}
  </section>;
}
