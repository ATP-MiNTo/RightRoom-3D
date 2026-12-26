import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { flushSave } from '../app/bootstrap';
import { useProjectStore } from '../store/projectStore';
import { createUpdateClient } from './update-client';
import { UpdateController } from './update-controller';
import { UpdateDialog, WhatsNewDialog } from './UpdateDialog';
import { UpdatePill } from './UpdatePill';
import './update.css';

/** Writes pending edits; false when they could not be stored, as in `reloadToUpdate`. */
async function saveProject(): Promise<boolean> {
  await flushSave();
  return useProjectStore.getState().saveStatus !== 'error';
}

export default function DesktopUpdates() {
  const [controller] = useState(
    () =>
      new UpdateController(
        createUpdateClient((command) => invoke(command)),
        saveProject,
      ),
  );
  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);
  return (
    <>
      <UpdatePill controller={controller} />
      {createPortal(
        <>
          <UpdateDialog controller={controller} />
          <WhatsNewDialog controller={controller} />
        </>,
        document.body,
      )}
    </>
  );
}
