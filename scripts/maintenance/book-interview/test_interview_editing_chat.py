import unittest

from interview_book_chat import book_scope, checked_blocks, ordered_blocks, theme_scope
from interview_story_chat import adoption_intent, approval_intent, focus_paragraphs, recover_quoted_edit, opening_restoration, restoration_material, restoration_rows, parse_answer, source_reply, source_signature, story_matches
from interview_editorial_round import fingerprint, story_material
from interview_episode_ledger import audited_items, ledger_summary


class EditingChatTests(unittest.TestCase):
    def test_named_scope_does_not_expand_to_entire_book(self):
        stories = [{"title": title} for title in ("冬の朝", "会社を手放した日", "孫との話")]
        self.assertEqual(book_scope("「会社を手放した日」だけを点検", stories)[0], stories[1:2])
        self.assertEqual(book_scope("会社を手放した日 という話以降を点検", stories)[0], stories[1:])
        with self.assertRaises(ValueError):
            book_scope("「存在しない話」だけ点検して", stories)
        with self.assertRaises(ValueError):
            book_scope("「会社を手放した日」から「存在しない話」まで", stories)

    def test_theme_scope_limits_requests_to_the_selected_theme(self):
        stories = [{"theme": "仕事・役割", "id": "a"},
                   {"theme": "幼い頃", "id": "b"}, {"theme": "仕事・役割", "id": "c"}]
        self.assertEqual(theme_scope("仕事・役割", stories), ([stories[0], stories[2]], "仕事・役割"))
        with self.assertRaises(ValueError):
            theme_scope("存在しないテーマ", stories)

    def test_evidence_and_source_revision(self):
        story = {"title": "働いた頃", "sourceIds": ["1:1"]}
        work = {"draft": {"coverage": [
            {"id":"1:1", "speaker":"narrator", "text":"たぶん3倍は働いた", "part":1, "start":8, "end":14},
            {"id":"1:2", "speaker":"interviewer", "text":"4倍ですか", "part":1, "start":15, "end":16},
        ]}}
        query = "「三倍」という言葉は元の音声にありますか？"
        answer = source_reply(work, story, query)
        self.assertEqual(answer["sources"][0]["start"], 8)
        self.assertNotIn("sources", source_reply(work, story, query.replace("三倍", "四倍")))
        entry = {"storyHash":fingerprint(story), "sourceHash":source_signature(work, story)}
        self.assertTrue(story_matches(work, story, entry))
        work["draft"]["coverage"][0]["text"] = "二倍は働いた"
        self.assertFalse(story_matches(work, story, entry))

    def test_order_proposal_moves_citations_with_the_paragraphs(self):
        blocks = [{"body":"後で答えた場面。", "sourceIds":["1:2"]},
                  {"body":"最初に答えた場面。", "sourceIds":["1:1"]}]
        story = {"paragraphs":blocks, "body":"\n\n".join(b["body"] for b in blocks),
                 "sourceIds":["1:1","1:2"], "listeningSpans":[{"part":1,"start":0,"end":40}]}
        rows = {"1:1":{"part":1,"start":5}, "1:2":{"part":1,"start":29}}
        result = ordered_blocks(story, rows)
        self.assertEqual(checked_blocks(story, result["blocks"]), blocks[::-1])
        self.assertIsNone(checked_blocks(story, blocks[:1]))

    def test_edit_request_keeps_original_paragraph_numbers(self):
        blocks = [{"本文":line, "本人の元発言":[]} for line in (
            "家族の話。", "次男が店を始めた。", "長男が挨拶した。", "長男とまた話をした。"
        )]
        self.assertEqual([i for i, _ in focus_paragraphs("長男との話で抜けたことを戻して", blocks)], [3,4])


    def test_model_quote_becomes_an_edit_only_when_backed_by_the_source(self):
        answer = {"reply":"「まだまだ、これからだよ」と言った。", "edits":[]}
        block = {"元の段落番号":2, "本文":"もう一度やってみた。", "本人の元発言":[{"発言":answer["reply"]}]}
        command = "本人らしい言い回しを戻してください。"
        fixed = recover_quoted_edit(answer,[block],command)
        self.assertEqual(fixed["edits"][0]["paragraph"], 2)
        self.assertIn(answer["reply"], fixed["edits"][0]["after"])
        self.assertEqual(recover_quoted_edit(answer,[{**block,"本人の元発言":[]}],command),answer)


    def test_recovery_can_include_confirmed_unassigned_source_inside_same_clip(self):
        story = {"id":"a","title":"病気のころ","include":True,"body":"本を読んだ。",
                 "sourceIds":["1:1","1:5"], "listeningSpans":[{"part":1,"start":0,"end":25}],
                 "paragraphs":[{"body":"本を読んだ。","sourceIds":["1:1","1:5"]}]}
        def line(i,speaker,story_ids):
            return {"id":f"1:{i}","speaker":speaker,"text":f"発言{i}","part":1,"start":i*3,
                    "end":i*3+1,"storyIds":story_ids,"status":"review"}
        work = {"draft":{"stories":[story,{"id":"b","include":False},{"id":"c","include":True}],
                         "coverage":[line(1,"narrator",["a"]),line(2,"narrator",["b"]),
                                     line(3,"interviewer",[]),line(4,"narrator",["c"]),line(5,"narrator",["a"])]}}
        eligible = restoration_rows(work,story)
        self.assertEqual(list(eligible[1]),["1:2"])
        output = {"reply":"追加の案です。","edits":[{"paragraph":1,"before":"本を読んだ。","after":"本を読んだ。発言2",
                                                   "sourceIds":["1:2"]}]}
        proposal = parse_answer(output,story,eligible)["proposal"]
        self.assertEqual(proposal["restored"],{"1":["1:2"]})
        output["edits"][0]["sourceIds"]=["1:3"]
        self.assertNotIn("proposal",parse_answer(output,story,eligible))


    def test_opening_answer_is_checked_and_available_to_chat_until_resolved(self):
        rows = [
            ("interviewer", "大変だった時期は何度ありましたか"),
            ("narrator", "3回ぐらい、続けられないかと思いました"),
            ("interviewer", "そうだったんですか"),
            ("narrator", "一つは、お客さんが急に減った時です"),
        ]
        coverage = [{"id": f"1:{i}", "part": 1, "start": i * 3, "end": i * 3 + 3,
                     "speaker": speaker, "text": text, "storyIds": []}
                    for i, (speaker, text) in enumerate(rows)]
        story = {"id": "a", "title": "お客さんが減った日", "include": True, "theme": "仕事・役割",
                 "body": rows[3][1], "sourceIds": ["1:3"], "questionIds": ["1:0"],
                 "listeningSpans": [{"part": 1, "start": 0, "end": 12}],
                 "paragraphs": [{"body": rows[3][1], "sourceIds": ["1:3"]}]}
        work = {"draft": {"stories": [story], "coverage": coverage}}
        [item] = audited_items(work)["a"]
        self.assertEqual(item["sourceIds"], ["1:1"])
        self.assertEqual(ledger_summary(audited_items(work))["pending"], 1)
        self.assertEqual(item["question"]["start"], 0)

        material = story_material(work, story, {})
        expanded, eligible = restoration_material(work, story, material, {}, "3回という話が入っていない。反映できますか？")
        self.assertEqual(expanded["冒頭の質問"][0]["text"], rows[0][1])
        self.assertEqual(list(eligible[1]), ["1:1"])
        self.assertEqual(expanded["段落別の資料"][0]["周辺の元発言"][0]["秒"], 3)
        restored = opening_restoration(work, story, "冒頭の質問への答えを戻してください", eligible)
        self.assertEqual(restored["proposal"]["restored"], {"1": ["1:1"]})
        self.assertIn(rows[1][1], restored["proposal"]["paragraphs"][0])
        self.assertIsNone(opening_restoration(work, story, "最後の段落を直して", eligible))

        self.assertNotIn("proposal", parse_answer({
            "reply": story["body"], "edits": [{"paragraph": 1, "before": story["body"], "after": story["body"]}]
        }, story, eligible))

        snapshot = story["body"]
        story["body"] = "三回ぐらい続けられないかと思いました。" + snapshot
        self.assertNotIn("a", audited_items(work))
        story["body"] = snapshot
        work["episodeLedger"] = {"a": [{**item, "status": "omitted", "reason": "別の場面ですでに紹介"}]}
        self.assertEqual([entry["status"] for entry in audited_items(work)["a"]], ["omitted"])
        self.assertEqual(restoration_rows(work, story), {})


    def test_chat_approval_commands_are_not_questions_or_qualified_requests(self):
        self.assertIs(approval_intent("これでオッケーとする。"),False)
        self.assertIs(approval_intent("これで入稿可としてオッケー。"),True)
        self.assertIs(adoption_intent("この変更案を採用して、入稿可とする"),True)
        self.assertIs(adoption_intent("この提案を反映してください。"),False)
        for text in ("これでオッケーですか？", "この変更案を採用して、入稿可ですか？", "今は入稿可としないで"):
            self.assertIsNone(approval_intent(text))
            self.assertIsNone(adoption_intent(text))
