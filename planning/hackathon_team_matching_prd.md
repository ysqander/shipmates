# Focused Spec: Hackathon Matchmaking Engine

## 1. Purpose

The matchmaking engine helps hackathon participants find teammates who improve their chance of forming a functional, high-output team.

The system does **not** try to predict friendship or personality compatibility. It optimizes for one practical question:

> Given this participant’s goals, skills, working style, and constraints, who would help them form a better hackathon team?

The core matching principle is **complementarity**, not similarity.

---

## 2. Scope

This spec covers only the matchmaking layer.

### Included

- Participant input requirements
- Structured participant profile
- Skill and role normalization
- Match scoring
- Risk penalties
- Team composition scoring
- AI usage in the matching process
- Match explanation output

### Excluded

- Organizer dashboard
- Discord bot commands
- Team check-ins
- Sponsor analytics
- Event management
- Judging/submission workflows
- Payment/pricing
- Notifications
- Messaging UX

---

## 3. Matching Objective

A good match should satisfy three conditions:

1. **They cover different useful functions.**  
   Example: backend builder + product/pitch person; AI engineer + frontend builder; domain expert + technical builder.

2. **They want a similar type of weekend.**  
   Example: both want to win and work intensely, or both want a relaxed learning experience.

3. **They reduce execution risk.**  
   Example: adding this person makes the team more likely to produce a working demo and coherent pitch.

The system should avoid recommending matches that look good superficially but create obvious execution problems.

---

## 4. Participant Inputs

Each participant should provide enough information to answer:

- What can this person actually contribute?
- How strong is the evidence for that contribution?
- What kind of team are they looking for?
- What type of working rhythm do they want?
- What role do they want to play?
- What role do they not want to play?

### Required Inputs

```text
name
current_team_status
track_interests
desired_role
roles_to_avoid
strongest_skills
what_can_you_ship_this_weekend
goal_for_event
intensity_level
preferred_work_style
availability
teammates_wanted
bad_fit_team_description
```

### Optional Inputs

```text
LinkedIn URL
GitHub URL
portfolio URL
personal website
prior hackathon demos
preferred tech stack
domain expertise
existing idea
proof links
```

---

## 5. Normalized Participant Profile

The system converts raw answers into a structured profile.

```json
{
  "participant_id": "string",
  "name": "string",
  "team_status": "looking | partially_teamed | full | solo",
  "track_interests": ["voice_ai", "healthcare", "developer_tools"],
  "desired_role": "frontend | backend | ai_ml | product | design | pitch | domain | hardware | devops | other",
  "roles_to_avoid": ["pitch", "frontend"],
  "skills": [
    {
      "name": "React",
      "category": "frontend",
      "self_confidence": 4,
      "evidence_level": 3
    }
  ],
  "can_ship": ["React prototype", "API integration"],
  "goal": "win | learn | network | portfolio | test_idea | recruit",
  "intensity": "relaxed | moderate | intense | all_nighter_ok",
  "work_style": {
    "speed_vs_quality": "fast_prototype | balanced | careful",
    "decision_style": "leader | consensus | independent",
    "communication_style": "frequent_sync | async | minimal"
  },
  "availability": {
    "full_event": true,
    "constraints": "string"
  },
  "wanted_teammates": ["frontend", "designer", "pitch"],
  "bad_fit": "string",
  "proof_links": [
    {
      "url": "string",
      "type": "github | linkedin | portfolio | demo | writing | other",
      "summary": "string"
    }
  ],
  "profile_confidence": "low | medium | high",
  "ai_summary": "string"
}
```

---

## 6. Role Categories

The matcher should use a small role taxonomy. Users may describe themselves freely, but the system maps them into these categories.

```text
frontend
backend
ai_ml
data
product
design
pitch
domain
hardware
devops
other
```

A participant may have multiple roles, but should have one primary desired role.

---

## 7. Evidence Levels

The system should distinguish between claimed ability and demonstrated ability.

```text
0 = no evidence
1 = vague self-claim
2 = concrete description, no link
3 = proof link or prior project
4 = strong shipped work / relevant demo / clear portfolio
```

Evidence should improve confidence, but should not dominate matching. Someone can still be a good match without polished proof.

---

## 8. Individual Match Score

The first version should use a deterministic scoring model.

```text
individual_match_score =
  35% skill_complementarity
+ 20% goal_alignment
+ 15% work_style_compatibility
+ 15% availability_overlap
+ 10% track_overlap
+  5% evidence_confidence
- risk_penalties
```

### 8.1 Skill Complementarity

High score when participants cover different useful capabilities.

Examples of strong complementarity:

```text
frontend + backend
ai_ml + frontend
product + fullstack
domain + ai_ml
design + backend
pitch + technical_builder
hardware + embedded_software
```

Low score when participants duplicate each other without covering a missing capability.

Examples of weak complementarity:

```text
three idea people, no builder
two pitch people, no technical owner
two backend people, no frontend or demo owner
two leaders, no executor
```

### 8.2 Goal Alignment

Participants should want a similar type of event experience.

Strong alignment:

```text
win + win
learn + learn
portfolio + portfolio
intense + intense
relaxed + relaxed
```

Weak alignment:

```text
win + relaxed
all_nighter_ok + strict daytime only
portfolio-focused + casual networking only
```

### 8.3 Work-Style Compatibility

Compare:

```text
speed_vs_quality
decision_style
communication_style
```

Some difference is acceptable, but severe mismatch should reduce the score.

### 8.4 Availability Overlap

Participants must have enough overlapping time to work together. Major availability mismatch should heavily penalize the recommendation.

### 8.5 Track Overlap

Participants interested in the same sponsor track, technology, or problem area receive a boost.

### 8.6 Evidence Confidence

The score receives a small boost if both participants have concrete proof of relevant skills.

---

## 9. Risk Penalties

Risk penalties are more important than small positive differences.

Apply penalties for:

```text
no obvious builder
no frontend/demo owner
no pitch owner
no deployment/API integration owner
major intensity mismatch
major availability mismatch
both want same leadership role
participant avoids role that match requires
profile is too vague
no shared track interest
team would become too large
team would remain too homogeneous
```

Example:

If two participants both want to “lead product” and neither wants to build, the system should not recommend them strongly even if they share track interests and work intensity.

---

## 10. Team Match Score

When evaluating a possible team, the system scores the team as a unit.

```text
team_score =
  30% role_coverage
+ 25% build_capability
+ 15% goal_alignment
+ 10% track_alignment
+ 10% work_style_compatibility
+ 10% evidence_confidence
- team_risk_penalties
```

### 10.1 Minimum Viable Software/AI Hackathon Team

A strong software/AI hackathon team usually needs coverage for:

```text
core builder
API/model/data integration
demo interface or presentation artifact
product/story/pitch
```

One person may cover multiple roles. The system should care about coverage, not headcount.

### 10.2 Team Size

Recommended team size:

```text
2–4 people = ideal
5 people = acceptable with clear roles
6+ people = penalize unless event format supports it
```

### 10.3 Missing Capability Output

For any proposed team, return:

```text
covered_roles
missing_roles
role_conflicts
execution_risks
recommended_next_teammate_type
```

Example:

```json
{
  "team_score": 74,
  "covered_roles": ["backend", "ai_ml", "product"],
  "missing_roles": ["frontend", "demo_polish"],
  "role_conflicts": [],
  "execution_risks": ["No clear deployment owner"],
  "recommended_next_teammate_type": "frontend builder who can create a presentable demo quickly"
}
```

---

## 11. AI Responsibilities

AI should support the matcher, not replace it.

### AI should do

```text
summarize messy participant answers
normalize skills and roles
extract likely contribution
classify proof links when possible
generate missing-info questions
generate match explanations
generate risk explanations
```

### AI should not do

```text
make opaque final match decisions
infer sensitive personal attributes
rank participants publicly
claim certainty about ability
scrape private profile data
invent skills not stated by the participant
```

The core score should remain deterministic and inspectable.

---

## 12. Missing-Information Handling

If a participant profile is too vague, the system should ask targeted follow-up questions before producing strong recommendations.

Examples:

```text
“You said you can do backend. Which stack can you use confidently this weekend?”
“You mentioned AI. Have you built with LLM APIs, speech models, computer vision, or something else?”
“Do you want to lead the pitch, support the pitch, or avoid presenting?”
“Are you trying to win, learn, or mostly meet people?”
“Can you link one project, repo, article, demo, or slide deck?”
```

If the participant does not answer, the system may still match them, but should mark profile confidence as low.

---

## 13. Match Output Format

Each recommendation should include:

```text
recommended_participant
match_score
main_reason
what_they_add
what_you_add_to_them
risks
suggested_next_step
```

Example:

```json
{
  "recommended_participant": "Maya",
  "match_score": 82,
  "main_reason": "Strong skill complementarity and shared interest in the voice AI track.",
  "what_they_add": "Frontend/demo-building ability and prior React experience.",
  "what_you_add_to_them": "Product framing, sponsor challenge interpretation, and pitch structure.",
  "risks": ["Neither profile shows strong deployment experience."],
  "suggested_next_step": "Talk for 10 minutes and decide whether to add a backend/API integration teammate."
}
```

The explanation should be more important than the numeric score.

---

## 14. Recommendation Rules

### Individual recommendations

For each participant, return:

```text
top 5 individual matches
1–2 stretch matches
1 warning if profile is too incomplete
```

### Team recommendations

For a partial team, return:

```text
top 5 people to add
missing role summary
risk summary
recommended team size
```

### Avoid recommendations when

```text
availability is incompatible
participant is marked team_full
participant avoids the role being requested
match has severe goal mismatch
profile confidence is too low and no useful overlap exists
```

---

## 15. MVP Algorithm

### Step 1: Collect participant answers

Use onboarding answers as primary source of truth.

### Step 2: Normalize profile

Use AI to convert free text into structured profile fields.

### Step 3: Validate profile

Check for missing mandatory fields and vague contribution claims.

### Step 4: Compute pairwise scores

For every participant pair:

```text
calculate skill complementarity
calculate goal alignment
calculate work-style compatibility
calculate availability overlap
calculate track overlap
calculate evidence confidence
apply penalties
```

### Step 5: Generate explanations

For top matches only, generate short explanations from structured data.

### Step 6: Compute team suggestions

For any partial team, evaluate candidates based on how much they improve role coverage and reduce execution risk.

### Step 7: Return ranked recommendations

Return recommendations with score, explanation, risks, and suggested next step.

---

## 16. Quality Bar

The matchmaking engine is good enough for MVP if:

```text
participants understand why someone was recommended
recommendations visibly improve role coverage
obvious bad matches are penalized
organizers or testers agree that suggested teams are plausible
profile vagueness is handled honestly
AI explanations do not overclaim
```

The system does not need perfect matching. It needs to be clearly better than random Discord introductions.

---

## 17. Core Design Decision

The matcher should not ask:

> Who is most similar to this participant?

It should ask:

> Who would make this participant, or this partial team, more likely to ship a good demo by the deadline?

That is the product.

