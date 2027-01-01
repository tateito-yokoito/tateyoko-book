import { saveBookAnswerWithPrivacy } from './bookAnswerPrivacy.js';
import { storyPhotoLimitMessage } from './storyPhotoLimit.js';

// A BOOK photo is uploaded to the existing private photos bucket, then
// acknowledged in a draft row. Neither step creates an answer or advances
// question progress. A later RPC commits answer + media rows atomically.
export class BookAnswerPhotoDraft {
  constructor({ client, userId, projectId, questionId, deviceDraft = null }) {
    if (!client || !userId || !projectId || !questionId) throw new Error('写真の下書き先を確認できません');
    Object.assign(this, { client, userId, projectId, questionId });
    this.pending = null;
    this.deviceDraft = deviceDraft;
    this.draftKey = [userId, projectId, questionId].join(':');
  }

  async list() {
    const { data, error } = await this.client.from('book_answer_photo_drafts')
      .select('id,storage_path,sort_order,meta_json')
      .eq('book_project_id', this.projectId).eq('user_question_id', this.questionId)
      .is('committed_at', null).order('sort_order');
    if (error) throw error;
    return Promise.all((data || []).map(async row => {
      const signed = await this.client.storage.from('photos').createSignedUrl(row.storage_path, 3600);
      if (signed.error || !signed.data?.signedUrl) throw signed.error || new Error('写真を読み込めません');
      return { ...row, url: signed.data.signedUrl };
    }));
  }

  validatePhoto(file) {
    if (!file || file.type !== 'image/jpeg' || file.size <= 0 || file.size > 25_000_000) {
      throw new Error('補正した25MB以下のJPEG写真を選んでください');
    }
  }

  async add(file, sortOrder = 0) {
    this.validatePhoto(file);
    if (this.deviceDraft) return this.stage(file, sortOrder);
    const pending = this.pending?.file === file ? this.pending : {
      file, id: crypto.randomUUID(), uploaded: false,
    };
    this.pending = pending;
    await this.register(pending, sortOrder);
    this.pending = null;
    return { id: pending.id, path: pending.path };
  }

  async restore() {
    if (this.deviceDraft) this.pending = await this.deviceDraft.load(this.draftKey);
    return this.pending;
  }

  async stage(file, sortOrder, answerId = null) {
    if (this.pending?.file === file && this.pending.answerId === answerId) return this.retry();
    const draft = { id: crypto.randomUUID(), file, sortOrder, answerId, registered: false };
    const pending = await this.deviceDraft.create(this.draftKey, draft);
    this.pending = pending;
    if (pending.id !== draft.id) {
      throw new Error('この問いに送信前の写真があります。先にその写真を再送してください。');
    }
    return this.retry();
  }

  retry() {
    if (!this.pending) return Promise.resolve(null);
    if (!this.sending) this.sending = this.sendPending(this.pending).finally(() => { this.sending = null; });
    return this.sending;
  }

  async sendPending(pending) {
    if (!pending.registered) {
      await this.register(pending, pending.sortOrder);
      // If attachment acknowledgement is lost, retry the idempotent attach RPC
      // directly. A registered photo may have already been committed remotely.
      if (pending.answerId && !await this.deviceDraft.markRegistered(this.draftKey, pending.id)) {
        throw new Error('端末の写真の下書きを確認できません。');
      }
      pending.registered = true;
    }
    if (pending.answerId) await this.attachRegisteredPhoto(pending.answerId, pending.id);
    await this.deviceDraft.clear(this.draftKey, pending.id);
    if (this.pending?.id === pending.id) this.pending = null;
    return { id: pending.id, path: this.storagePath(pending.id), answerId: pending.answerId };
  }

  storagePath(photoId) {
    return `${this.userId}/${this.projectId}/draft/${photoId}.jpg`;
  }

  async register(pending, sortOrder) {
    pending.path = this.storagePath(pending.id);
    if (!pending.uploaded) {
      // The storage client wraps blobs in multipart. Safari can send an
      // empty multipart body for an image restored from IndexedDB.
      const body = this.deviceDraft ? (pending.bytes ?? await pending.file.arrayBuffer()) : pending.file;
      if (this.deviceDraft && !body.byteLength) throw new Error('端末の写真データを読み込めませんでした。');
      const { error } = await this.client.storage.from('photos').upload(pending.path, body, {
        contentType: 'image/jpeg', upsert: false,
      });
      // A retry can find its immutable object if the first response was lost.
      if (error && String(error.statusCode || error.status) !== '409') throw error;
      pending.uploaded = true;
    }
    const { data, error } = await this.client.rpc('register_shared_question_photo', {
      input_project_id: this.projectId, input_question_id: this.questionId,
      input_photo_id: pending.id, input_storage_path: pending.path,
      input_sort_order: sortOrder, input_meta: { content_type: 'image/jpeg' },
    });
    if (error?.message?.includes('Too many photos')) throw new Error(storyPhotoLimitMessage);
    if (error || data?.status !== 'saved') throw error || new Error('写真を登録できませんでした');
  }

  async attachRegisteredPhoto(answerId, photoId) {
    const { error } = await this.client.rpc('attach_book_question_photo', {
      p: this.projectId, q: this.questionId, target: answerId, photo: photoId,
    });
    if (error) throw error;
  }

  async attachToAnswer(file, answerId, sortOrder) {
    if(this.client.attachMedia){
      this.attachment={file};
      const result = await this.client.attachMedia(answerId,file);
      this.attachment=null;
      return result;
    }
    if (this.deviceDraft) {
      this.validatePhoto(file);
      return this.stage(file, sortOrder, answerId);
    }
    const draft = this.attachment?.file === file ? this.attachment.draft : await this.add(file, sortOrder);
    this.attachment = {file, draft};
    await this.attachRegisteredPhoto(answerId, draft.id);
    this.attachment = null;
    return draft;
  }

  async remove(photoId) {
    const { data: path, error } = await this.client.rpc('remove_book_answer_photo_draft', {
      input_photo_id: photoId,
    });
    if (error || !path) throw error || new Error('写真を外せませんでした');
    // Failure here leaves a private, unreferenced object; it cannot reappear
    // in the answer. Cleanup can be retried without changing formal progress.
    const removed = await this.client.storage.from('photos').remove([path]);
    return { removed: !removed.error, path };
  }

  async completePhotoOnly(sequenceOrder, photoIds, locked = false) {
    if (!photoIds?.length || this.pending) throw new Error('写真の保存を確認してください');
    const { data, error } = await saveBookAnswerWithPrivacy(this.client, 'complete_book_answer_with_photos', {
      input_project_id: this.projectId, input_sequence_order: sequenceOrder,
      input_photo_ids: photoIds,
    }, locked);
    if (error || data?.status !== 'saved') throw error || new Error('回答を確定できませんでした');
    return data;
  }
}
