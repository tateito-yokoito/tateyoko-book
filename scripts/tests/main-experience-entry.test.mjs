import assert from 'node:assert/strict';
import test from 'node:test';
import { paidOnboardingCheckpoint } from '../../src/lib/paidOnboarding.js';
import { requiresMainExperienceStart } from '../../src/lib/mainExperienceEntry.js';

test('a paid BOOK can save the optional opening answer before starting the main experience', () => {
  const project = {
    access_status: 'paid',
    production_method_v2: 'self_or_family',
    onboarding_status: 'in_progress',
    onboarding_overview_completed_at: '2026-12-13T00:00:00Z',
    onboarding_ritual_step: 'starting_conversation',
  };
  const opening = [1, 2, 3].map(sequence_order => ({
    sequence_order, status: 'answered', onboarding_group: 'starting_conversation',
  }));
  const optional = {
    question_id: 'BOOK_OPTIONAL_OPENING_FREE',
    question_role: 'opening_free',
    onboarding_group: 'starting_conversation',
    sequence_order: 30,
    status: 'pending',
  };
  assert.equal(requiresMainExperienceStart(optional), false);
  assert.equal(paidOnboardingCheckpoint(project, [...opening, { ...optional, status: 'answered' }]),
    'starting_conversation_complete');
});

test('a regular or extra story question still requires explicit main experience start', () => {
  assert.equal(requiresMainExperienceStart({ sequence_order: 5, onboarding_group: 'first_story' }), true);
  assert.equal(requiresMainExperienceStart({ sequence_order: 31, question_role: 'theme_extra' }), true);
  assert.equal(requiresMainExperienceStart({ sequence_order: 30, onboarding_group: 'starting_conversation' }), true);
});

test('skipping the optional opening question advances and stays complete after reload', () => {
  const project = {
    access_status: 'paid', onboarding_status: 'in_progress',
    onboarding_overview_completed_at: '2026-12-13T00:00:00Z',
  };
  const required = [1, 2, 3].map(sequence_order => ({
    sequence_order, status: 'answered', onboarding_group: 'starting_conversation',
  }));
  const optional = { question_id: 'BOOK_OPTIONAL_OPENING_FREE', status: 'pending',
    onboarding_group: 'starting_conversation', sequence_order: 30 };

  assert.equal(paidOnboardingCheckpoint(project, [...required, optional]), 0);
  assert.equal(paidOnboardingCheckpoint(project, [...required, { ...optional, status: 'skipped' }]),
    'starting_conversation_complete');
  assert.equal(paidOnboardingCheckpoint(project, [{ ...required[0], status: 'pending' }, ...required.slice(1),
    { ...optional, status: 'skipped' }]), 0);
});
