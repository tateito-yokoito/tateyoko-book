import {familyQuestion} from './familyVoice.js';
import { STORY_PHOTO_LIMIT, storyPhotoLimitMessage } from './storyPhotoLimit.js';

// The selected Person/Project, never the original recording actor, is the scope.
export function createFamilyStoryAccess(client, api, projectId) {
  const uploads = new WeakMap();
  const subject = async () => {
    const workspace = await api.workspace(projectId);
    if (workspace?.project_id !== projectId || !canProduce(workspace)) throw Error('語りを開けませんでした。');
    return workspace;
  };
  const invoke = async (name, body) => {
    const {error} = await client.rpc(name, {p:projectId,...body});
    if (error) throw Error(error.code === '40001' ? '別の操作で本文が更新されました。読み込み直してから編集してください。' : '保存できませんでした。もう一度お試しください。');
  };
  return {
    async list() {
      const workspace = await subject();
      const questionSet = workspace.questions.map((q,i) => ({...familyQuestion(q),sequence_order:i+1,chapter_label:q.chapter || ''}));
      const indices = new Map(questionSet.map(q=>[q.user_question_id,q.sequence_order]));
      const {data, error} = await client.from('answers')
        .select('id,book_project_id,user_question_id,transcript_raw,transcript_clean,transcript_readable,transcript_essay,transcript_edited,selected_style,snippet,created_at,meta_json')
        .eq('book_project_id',projectId).order('created_at');
      if (error) throw Error('語りを読み込めませんでした。');
      if ((data || []).some(a=>a.book_project_id!==projectId)) throw Error('語りの保存先を確認できませんでした。');
      // Archived assignments are retained in the BOOK but are not part of this active question list.
      const answers=(data || []).filter(a=>indices.has(a.user_question_id))
        .map(a=>({...a,sequence_order:indices.get(a.user_question_id)}));
      const mediaByAnswerId={};
      if(answers.length){
        const {data:media,error:mediaError}=await client.from('media_assets')
          .select('id,answer_id,book_project_id,asset_type,storage_path,meta_json,created_at')
          .eq('book_project_id',projectId).in('answer_id',answers.map(a=>a.id)).order('created_at');
        if(mediaError)throw Error('音声・写真を読み込めませんでした。');
        for(const m of media || []){
          if(m.book_project_id!==projectId || !answers.some(a=>a.id===m.answer_id))throw Error('記録の保存先を確認できませんでした。');
          const url=['photo','audio'].includes(m.asset_type)?await api.mediaUrl(m.asset_type,m.storage_path).catch(()=>null):null;
          if(!url && ['photo','audio'].includes(m.asset_type))continue;
          (mediaByAnswerId[m.answer_id] ||= []).push({...m,url});
        }
      }
      return {answers,mediaByAnswerId,questionSet};
    },
    async saveEdit(answer,style,body){
      await subject();
      await invoke('family_edit_story',{answer_id:answer.id,style,body,expected:{style:answer.selected_style ?? null,body:answer.transcript_edited ?? null}});
    },
    async addPhoto(file,answerId,replacing=null){
      await subject();
      if (!replacing) {
        const { count, error } = await client.from('media_assets')
          .select('id',{ count:'exact', head:true }).eq('answer_id',answerId).eq('asset_type','photo');
        if (error) throw Error('写真の枚数を確認できませんでした。');
        if ((count || 0) >= STORY_PHOTO_LIMIT) throw Error(storyPhotoLimitMessage);
      }
      // File identity + destination retain the same upload on a lost response.
      let targets=uploads.get(file);if(!targets){targets=new Map();uploads.set(file,targets);}
      const key=`${answerId}:${replacing || 'new'}`;
      if(!targets.has(key))targets.set(key,await api.reserve(projectId,file,'photo'));
      await invoke('family_attach_story_photo',{answer_id:answerId,upload_id:targets.get(key).id,replacing});
    },
    async removePhoto(photo){await subject();await invoke('family_remove_story_photo',{photo_id:photo.id});},
  };
}
import {canProduce} from './familyConnection.js';
