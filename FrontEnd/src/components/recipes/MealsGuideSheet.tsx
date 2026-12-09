'use no memo'; // see FRONTEND.md section 14
import { GuideSheet, type GuideRow } from '../GuideSheet';
import { MAX_SHARED_MEALS, MIN_INGREDIENTS } from '../../features/recipes/limits';

interface Props {
  visible: boolean;
  onClose: () => void;
  sharedCount: number; // how many of YOUR meals are shared right now
}

// The grey "i" guide for the Meals screen, including its limits.
export function MealsGuideSheet({ visible, onClose, sharedCount }: Props) {
  const rows: GuideRow[] = [
    {
      icon: 'restaurant-outline',
      title: 'Your Meals and Shared Meals',
      body: 'Your Meals has the meals you made and the shared meals you saved (they have a green star and "Created By"). Shared Meals shows meals other people chose to share.',
    },
    {
      icon: 'checkmark-circle-outline',
      title: 'Pantry Match',
      body: 'A count like 3/5 means you already have 3 of the meal\'s 5 ingredients. Green means you have everything, amber means at least half, gray means less.',
    },
    {
      icon: 'time-outline',
      title: '"Uses" tag',
      body: 'The meal uses food in your kitchen that is about to expire, so cooking it helps you waste less.',
    },
    {
      icon: 'share-social',
      blue: true,
      title: 'Blue share icon',
      body: 'This meal of yours is shared right now. Other people can see it on the Shared Meals tab and save it.',
    },
    {
      icon: 'people-outline',
      title: `Sharing: up to ${MAX_SHARED_MEALS} meals`,
      body: `Open one of your meals and tap the share icon. Each account can share up to ${MAX_SHARED_MEALS} meals at a time (you are sharing ${sharedCount} of ${MAX_SHARED_MEALS}). Unshare one to free a spot. Unsharing hides it from people who saved it, but your own copy stays. Nobody can edit your meal.`,
    },
    {
      icon: 'add-circle-outline',
      title: 'Adding a meal',
      body: `Tap the + button and choose Add a Meal. A meal needs a title, at least ${MIN_INGREDIENTS} different ingredients and at least one step. Titles and ingredients must be real food, and inappropriate language or photos are not allowed.`,
    },
    {
      icon: 'star-outline',
      title: 'Saving someone else\'s meal',
      body: 'Open a shared meal and tap save. You see the owner\'s version, so you cannot edit it, and it disappears if they unshare or delete it. You can remove it from your meals any time.',
    },
    {
      icon: 'options-outline',
      title: 'Search, sort and filters',
      body: 'Best match puts the meals your kitchen covers best first, with a small boost for using food that is about to expire. You can also sort by newest or A to Z, or show only meals you can make now.',
    },
    {
      icon: 'flame-outline',
      title: 'I cooked this',
      body: 'Inside a meal, tap I cooked this to take the ingredients you used out of your kitchen.',
    },
  ];

  return <GuideSheet visible={visible} onClose={onClose} title="How Meals works" rows={rows} />;
}
