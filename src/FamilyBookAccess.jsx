import {BookParticipantEntry} from './BookParticipantRoles.jsx';
import React, { useEffect, useRef, useState } from 'react';
import FamilyProductionEntry from './FamilyProductionEntry.jsx';
import { familyBookProjectShelfHref, familyBookShelfHref, getBookProductionPhase, isActivePurchasedBook, loadBookProductionProject } from './lib/bookProductionEntry.js';

// A BOOK-only invitation does not enroll its recipient in the household.
export default function FamilyBookAccess({ client, projectId, userId }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [producing, setProducing] = useState(false);
  const checkoutSync = useRef(null);
  const href = familyBookProjectShelfHref(projectId);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const project = await loadBookProductionProject(client,projectId);
      if (!isActivePurchasedBook(project)) throw new Error('このBOOKを開けませんでした。');
      const params = new URLSearchParams(window.location.search);
      if (params.get('checkout') === 'success') {
        const sessionId = params.get('session_id');
        if (!sessionId) throw new Error('BOOKのお支払いを確認できませんでした。');
        checkoutSync.current ||= client.functions.invoke('sync-checkout-session',{ body:{ sessionId } });
        const { data,error } = await checkoutSync.current;
        if (error || !data?.paid || data.order?.book_project_id !== projectId)
          throw new Error('BOOKのお支払いを確認できませんでした。');
      }

      const [phase, households] = await Promise.all([
        getBookProductionPhase(client,projectId), client.rpc('list_family_place_households'),
      ]);
      if (households.error) throw households.error;
      if (!live) return;
      let familyId = project.family_id;
      if (!familyId && households.data?.length) {
        const { data: person } = await client.from('persons').select('family_id').eq('id',project.subject_person_id).maybeSingle();
        familyId = person?.family_id;
      }
      if (!live) return;
      if (households.data?.some(group => group.id === familyId)) {
        window.location.replace(familyBookShelfHref(project.subject_person_id,familyId));
        return;
      }
      const publication = phase === 'published' ? await client.from('voice_publications')
        .select('public_id').eq('book_project_id',projectId).eq('status','published').limit(1).maybeSingle() : null;
      if (live) {
        setBook({ project,phase,publicId:publication?.data?.public_id });
        if (params.has('checkout')) window.history.replaceState({},'',href);
      }
    };
    void load().catch(() => { if (live) setError('このBOOKを開けませんでした。招待先のアカウントと制作権限をご確認ください。'); });
    return () => { live=false; };
  }, [client,projectId,userId,href]);

  if (producing && book?.project?.id === projectId) return <div className="app-container--book-light">
    <FamilyProductionEntry client={client} projectId={projectId} returnHref={href}/>
  </div>;
  return <main className="fp-app fp-section">
    <a href="/app">← 家族アプリへ</a>
    <h1>本棚</h1>
    {error ? <p role="alert">{error}</p> : book?.project?.id === projectId ? <section className="fp-card">
      <h2>{book.project.title || '招待されたBOOK'}</h2>
      {book.phase === 'producing' && <button className="fp-primary" type="button" onClick={() => setProducing(true)}>BOOK制作を再開する</button>}
      {book.phase === 'producing' && <BookParticipantEntry client={client} projectId={projectId}/>}
      {book.phase === 'confirmed' && <p>BOOKの仕上がりを確認しています。</p>}
      {book.publicId && <a className="fp-primary" href={`/?voice=${encodeURIComponent(book.publicId)}`}>Webブックを読む</a>}
    </section> : <p role="status">BOOKを確認しています…</p>}
  </main>;
}
