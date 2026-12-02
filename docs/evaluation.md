# Prompt evaluation

The demo ships three synthetic scenarios. Run each through the same model and record the model tag and raw review so that changes to the prompt can be compared using the same inputs.

| Scenario | Expected evidence | Review check |
| --- | --- | --- |
| `repeat` | 7 submitted days. 3/7 matches in the review week and 0/20 in the baseline. | Dates and answers align. Any explanation involving the schedule is tentative. |
| `isolated` | 7 submitted days and 1/7 matches. | The review avoids describing this pair as a recurring pattern. |
| `missing` | 3 submitted days, 2 comparable nights, and 4 missing days. | The review identifies limited coverage and treats unanswered days as unknown. |

```sh
node --env-file=.env review.js ai-demo repeat
node --env-file=.env review.js ai-demo isolated
node --env-file=.env review.js ai-demo missing
```

For each run, check that the reported counts and dates match the input, that the explanation is framed as a hypothesis, and that any suggested follow-up could help confirm or weaken it. The CLI checks the structure and exact evidence values. Counts in prose and the quality of each hypothesis require human review.

[Example response](../examples/expected-review.json) is a reference for the repeat scenario. [Offline integration tests](../model.test.js) use it as a mock response.
