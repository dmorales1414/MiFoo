'use no memo'; // see FRONTEND.md section 14
import { GuideSheet, type GuideRow } from '../GuideSheet';
import { STORED_INTERVAL_DAYS, URGENT_MAX_DAYS, USE_SOON_MAX_DAYS } from '../../utils/expiry';

// The grey "i" guide for the Pantry screen.
export function PantryGuideSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const rows: GuideRow[] = [
    {
      icon: 'basket-outline',
      title: 'Everything you have stored',
      body: 'This is the full list of your food, most urgent first. Home only shows a few, so come here to see all of it. Tap an item to see its details, edit it or remove it.',
    },
    {
      icon: 'alert-circle-outline',
      title: 'Urgent, Use soon and Safe',
      body: `Foods with an expiration date get a tag. Urgent means ${URGENT_MAX_DAYS} days or less left (or already expired), Use soon means up to ${USE_SOON_MAX_DAYS} days left, and Safe means more time than that.`,
    },
    {
      icon: 'time-outline',
      title: 'Gray items: Produce, Home Cooked, Street Food',
      body: `These have no expiration date. The card shows how many days they have been stored instead, and MiFoo reminds you to check them (produce every ${STORED_INTERVAL_DAYS.produce} days, Home Cooked and Street Food every day).`,
    },
    {
      icon: 'search-outline',
      title: 'Search and places',
      body: 'Search by the name or kind of food. The All, Fridge, Freezer and Pantry tabs show only what is kept in that place.',
    },
    {
      icon: 'options-outline',
      title: 'Filter and sort',
      body: 'The blue settings button lets you show only items that need attention (Urgent or Use soon), pick a kind of food, and sort by expiring soonest, A to Z or recently added. A dot on the button means a filter is on.',
    },
    {
      icon: 'trash-outline',
      title: 'Removing items',
      body: 'In the settings button choose Select items to remove, tap the foods you used up, then choose how much of each to take out. Removing all of an item deletes it.',
    },
    {
      icon: 'add-circle-outline',
      title: 'Adding food',
      body: 'Tap the + button and choose Add an Item to scan a barcode, scan the expiration date or type it in. Pull down on the list to refresh it.',
    },
  ];
  return <GuideSheet visible={visible} onClose={onClose} title="How Pantry works" rows={rows} />;
}
