import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const vite = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const { default: ApprovedHome } = await vite.ssrLoadModule('/src/home/ApprovedHome.jsx');

function home(phase, supportedActions = null) {
  return renderToStaticMarkup(React.createElement(ApprovedHome, {
    bookPhase: phase,
    bookProjectId: phase === 'published' ? 'test-published-project' : null,
    questionSet: [],
    supportedActions,
    onOpenBookBuilder() {},
    onStartTalking() {},
    onStartPhotoStory() {},
    onStartVideoStory() {},
    onOpenQuestionLibrary() {},
    onOpenStoryPages() {},
    returnToFamilyHref: "/app?tab=books",
  }));
}

test('all roles use the same BOOK phase for production controls and bookshelf', () => {
  const roles = [
    null,
    { record: true, photo: true, video: true, stories: true, book: true },
    { record: true, photo: true, video: true, stories: true, book: true },
    { record: true, photo: true, video: true, stories: true, book: true },
  ];
  for (const role of roles) {
    const editing = home('editing', role);
    assert.match(editing, /人生を語る/);
    assert.match(editing, /質問と収録内容/);
    assert.match(editing, /BOOKを仕上げる/);

    const review = home('review', role);
    assert.match(review, /BOOKを仕上げる/);
    assert.doesNotMatch(review, /人生を語る|質問と収録内容/);

    const published = home('published', role);
    assert.match(published, /記憶のかけら/);
    assert.match(published, /公開後のメニュー/);
    assert.match(published, /href="\/app\?tab=books"/);
    assert.doesNotMatch(published, /BOOKを仕上げる|人生を語る|質問と収録内容/);
  }
});

test.after(async () => { await vite.close(); });
