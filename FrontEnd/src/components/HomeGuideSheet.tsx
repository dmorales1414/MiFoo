'use no memo'; // see FRONTEND.md section 14
import { GuideSheet, type GuideRow } from './GuideSheet';

// The grey "i" guide for the Home screen.
export function HomeGuideSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const rows: GuideRow[] = [
    {
      icon: 'restaurant-outline',
      title: 'Recommended meals',
      body: 'The cards at the top are meals picked for your kitchen. Meals that use food about to expire come first, then meals you already have most of the ingredients for. Tap a card to open it.',
    },
    {
      icon: 'people-outline',
      title: 'Shared by other people',
      body: 'A card that says "Shared by" is a meal another MiFoo user shared that fits your kitchen. Open it and tap save to keep it in your meals.',
    },
    {
      icon: 'checkmark-circle-outline',
      title: '"Uses" and "Ready to cook"',
      body: '"Uses" lists food of yours that is about to expire. "Ready to cook" means you have every ingredient right now.',
    },
    {
      icon: 'basket-outline',
      title: 'What to use first',
      body: 'Below the meals is your food, most urgent first. The All, Fridge, Freezer and Pantry tabs show only that place. Home shows a few items; tap See all to open the Pantry tab.',
    },
    {
      icon: 'notifications-outline',
      title: 'The bell',
      body: 'The bell lists food that is expired or about to expire, produce and leftovers that are due for a check, and saved meals whose owner changed them. A red dot means something new since you last looked.',
    },
    {
      icon: 'add-circle-outline',
      title: 'The + button',
      body: 'Use the + button at the bottom to add a food item or a meal.',
    },
  ];
  return <GuideSheet visible={visible} onClose={onClose} title="How Home works" rows={rows} />;
}
