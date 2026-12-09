import { useCallback, useMemo, useRef, useState } from 'react';

import { ApiError } from '../../services/api';
import { MIN_INGREDIENTS, distinctIngredientCount } from './limits';
import type { PickedPhoto } from '../../services/photoPicker';
import type { Recipe, RecipeInput } from '../../types/recipe';
import { cleanServingsInput, parseCalories, parseServings, parseTime, timeToDraft, type TimeDraft } from './overview';
import { parseQuantity, quantityToText } from './quantity';

export interface IngredientDraft {
  key: string;
  name: string;
  quantity: string; // text, so "1/2" can be typed
  unit: string | null;
}
export interface StepDraft {
  key: string;
  text: string;
}
// The picture: nothing, the one already saved on the server, or a newly chosen one.
export type PhotoState =
  | { kind: 'none' }
  | { kind: 'saved'; url: string }
  | { kind: 'new'; photo: PickedPhoto };

export const MAX_INGREDIENTS = 60;
export const MAX_STEPS = 60;
export const MAX_STEP_LENGTH = 1000;

// "1. Chop the onion" / "- Chop the onion" -> "Chop the onion"
function cleanStep(line: string): string {
  return line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim();
}

// All the state of the Create recipe form, shared by "new" and "edit" screens.
export function useRecipeForm(initial?: Recipe) {
  const counter = useRef(0);
  const nextKey = () => `k${counter.current++}`;

  // The one field the server rejected (inappropriate language, not a food...). It is drawn in red
  // until the person edits it. `key` is an ingredient/step key, or "title" / "input" (the add-step box).
  const [problem, setProblem] = useState<{ key: string; message: string } | null>(null);
  const clearProblem = useCallback((key: string) => setProblem((p) => (p && p.key === key ? null : p)), []);
  const [title, setTitleRaw] = useState(initial?.title ?? '');
  const setTitle = useCallback((text: string) => {
    setTitleRaw(text);
    setProblem((p) => (p && p.key === 'title' ? null : p));
  }, []);
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(() =>
    (initial?.ingredients ?? []).map((i) => ({
      key: nextKey(),
      name: i.name,
      quantity: quantityToText(i.quantity),
      unit: i.unit,
    })),
  );
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    (initial?.steps ?? []).map((text) => ({ key: nextKey(), text })),
  );
  const [stepInput, setStepInputRaw] = useState('');
  const setStepInput = useCallback((text: string) => {
    setStepInputRaw(text);
    setProblem((p) => (p && p.key === 'input' ? null : p));
  }, []);
  // Overview (all optional)
  const [prep, setPrep] = useState<TimeDraft>(() => timeToDraft(initial?.prepMinutes));
  const [cook, setCook] = useState<TimeDraft>(() => timeToDraft(initial?.cookMinutes));
  // Meals saved before servings were checked may hold text like "about 4": keep only the numbers,
  // so editing such a meal is not blocked by a field the person did not touch.
  const [servings, setServingsRaw] = useState(() => cleanServingsInput(initial?.servings ?? '').trim());
  const setServings = useCallback((text: string) => setServingsRaw(cleanServingsInput(text)), []);
  const [calories, setCalories] = useState(initial?.caloriesPerServing != null ? String(initial.caloriesPerServing) : '');
  const [photo, setPhoto] = useState<PhotoState>(
    initial?.imageUrl ? { kind: 'saved', url: initial.imageUrl } : { kind: 'none' },
  );

  // ---- ingredients ----
  const addIngredient = useCallback((name: string, unit: string | null = null, quantity = '1') => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    setIngredients((list) =>
      list.length >= MAX_INGREDIENTS ? list : [...list, { key: nextKey(), name: clean.slice(0, 100), quantity, unit }],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const updateIngredient = useCallback((key: string, patch: Partial<IngredientDraft>) => {
    if (patch.name !== undefined) clearProblem(key);
    setIngredients((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }, []);
  const removeIngredient = useCallback((key: string) => {
    clearProblem(key);
    setIngredients((list) => list.filter((i) => i.key !== key));
  }, []);

  // ---- steps ----
  // Pasting several lines adds several steps ("one step per line").
  const addStepsFromInput = useCallback(() => {
    const lines = stepInput.split('\n').map(cleanStep).filter(Boolean);
    if (lines.length === 0) return;
    setSteps((list) =>
      [...list, ...lines.map((text) => ({ key: nextKey(), text: text.slice(0, MAX_STEP_LENGTH) }))].slice(0, MAX_STEPS),
    );
    setStepInput('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepInput]);
  const updateStep = useCallback((key: string, text: string) => {
    clearProblem(key);
    setSteps((list) => list.map((s) => (s.key === key ? { ...s, text } : s)));
  }, []);
  const removeStep = useCallback((key: string) => {
    clearProblem(key);
    setSteps((list) => list.filter((s) => s.key !== key));
  }, []);

  // ---- the server rejected a field ----
  // Call with whatever the save threw. Returns true when it pointed at a field of this form (the
  // field is now red), so the screen can show the message without a pop-up.
  const flagError = useCallback(
    (e: unknown): boolean => {
      if (!(e instanceof ApiError) || !e.field) return false;
      let key: string | null = null;
      if (e.field === 'title') key = 'title';
      else if (e.field === 'ingredients' && e.index !== undefined) key = ingredients[e.index]?.key ?? null;
      else if (e.field === 'steps' && e.index !== undefined) {
        // The server counts the saved steps and then the text typed in the add-step box.
        const all = [
          ...steps.map((s) => ({ key: s.key, text: cleanStep(s.text) })),
          ...stepInput.split('\n').map((t) => ({ key: 'input', text: cleanStep(t) })),
        ].filter((s) => s.text);
        key = all[e.index]?.key ?? null;
      }
      if (!key) return false;
      setProblem({ key, message: e.message });
      return true;
    },
    [ingredients, steps, stepInput],
  );

  // ---- what is still missing ----
  const pendingSteps = stepInput.split('\n').map(cleanStep).filter(Boolean);
  const finalSteps = [...steps.map((s) => cleanStep(s.text)), ...pendingSteps].filter(Boolean);
  const badAmounts = ingredients.filter((i) => parseQuantity(i.quantity) === null).length;

  const missing = useMemo(() => {
    const list: string[] = [];
    if (!title.trim()) list.push('a title');
    const have = distinctIngredientCount(ingredients.map((i) => i.name));
    if (have < MIN_INGREDIENTS) {
      list.push(`at least ${MIN_INGREDIENTS} different ingredients (${have} so far)`);
    }
    if (finalSteps.length === 0) list.push('at least one step');
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, ingredients, finalSteps.length]);

  const prepParsed = parseTime(prep);
  const cookParsed = parseTime(cook);
  const caloriesParsed = parseCalories(calories);
  const servingsParsed = parseServings(servings);
  const badOverview = [prepParsed.ok, cookParsed.ok, servingsParsed.ok, caloriesParsed.ok].filter((ok) => !ok).length;

  const canSubmit = missing.length === 0 && badAmounts === 0 && badOverview === 0;

  // What to send to the backend. A step typed but not added with the + button still counts.
  const toInput = useCallback((): RecipeInput | null => {
    if (!canSubmit) return null;
    return {
      title: title.trim().replace(/\s+/g, ' '),
      ingredients: ingredients.map((i) => ({
        name: i.name.trim(),
        quantity: parseQuantity(i.quantity) as number,
        unit: i.unit,
      })),
      steps: finalSteps.map((s) => s.slice(0, MAX_STEP_LENGTH)),
      prepMinutes: prepParsed.minutes,
      cookMinutes: cookParsed.minutes,
      servings: servingsParsed.value,
      caloriesPerServing: caloriesParsed.value,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSubmit, title, ingredients, steps, stepInput, prep, cook, servings, calories]);

  return {
    title, setTitle,
    ingredients, addIngredient, updateIngredient, removeIngredient,
    steps, stepInput, setStepInput, addStepsFromInput, updateStep, removeStep,
    photo, setPhoto,
    prep, setPrep, cook, setCook, servings, setServings, calories, setCalories,
    missing, badAmounts, badOverview, canSubmit, toInput, ingredientsHave: distinctIngredientCount(ingredients.map((i) => i.name)),
    problem, flagError,
  };
}

export type RecipeForm = ReturnType<typeof useRecipeForm>;
