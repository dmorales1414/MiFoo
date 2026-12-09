import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ApiError, createItem, updateItem } from '../../services/api';
import { categoryFor } from '../items/classification';
import { useAddItem } from './AddItemContext';
import { validateDraft } from './validation';

// Shared by the Review and Manual screens: validate, then send POST /items (new item) or
// PATCH /items/{id} (when the Update button was used), and go back.
export function useSubmitItem() {
  const { draft } = useAddItem();
  const [submitting, setSubmitting] = useState(false);
  // A field the server rejected, with the text it rejected. It stays red until that text changes.
  const [rejected, setRejected] = useState<{ field: string; message: string; value: string } | null>(null);
  const { valid, errors } = validateDraft(draft);

  const submit = async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    setRejected(null);
    try {
      const classification = draft.classification.trim() || null;
      const category = categoryFor(classification);
      const fields = {
        itemName: draft.itemName.trim(),
        category,
        // Produce, Home Cooked and Street Food never carry a date (the server drops it anyway).
        expirationDate: category === 'packaged' ? draft.expirationDate : null,
        quantity: draft.quantity,
        location: draft.location,
        classification,
      };
      if (draft.editingId) {
        await updateItem(draft.editingId, fields);
        // Back to that item's page (it reloads when it regains focus).
        router.dismissTo({ pathname: '/item/[id]', params: { id: draft.editingId } });
      } else {
        await createItem(fields);
        // Close the whole add-item flow. Home reloads its list when it regains focus.
        router.dismissTo('/');
      }
    } catch (error) {
      if (error instanceof ApiError && error.field === 'itemName') {
        setRejected({ field: 'itemName', message: error.message, value: draft.itemName });
        return;
      }
      Alert.alert("Couldn't save the item", error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Red message for the item name when the server refused it (language / not a food).
  const serverNameError = rejected && rejected.value === draft.itemName ? rejected.message : undefined;

  return { submit, submitting, valid, errors, serverNameError };
}
