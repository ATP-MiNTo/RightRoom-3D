import { useEffect, useRef, useState } from 'react';
import { ROOMPLAN_EXTENSION } from '@rp/schema';
import { getDb } from '../persistence/db';
import {
  createProject,
  deleteProject,
  listProjects,
  renameProject,
  type ProjectSummary,
} from '../persistence/projects';
import { guarded } from '../persistence/storage';
import { useProjectStore } from '../store/projectStore';
import { askConfirm, askText } from './ask';
import { flushSave, switchProject } from './bootstrap';
import { Dialog } from './Dialog';
import { MessageBanner } from './MessageBanner';
import { exportProject, importProjectFile } from './projectFile';
import { StorageSection } from './StorageNotices';
import { DailyCheckSlot } from '../update/UpdateSlot';

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState('');
  const current = useProjectStore((s) => s.project.id);
  // one export or import at a time; the buttons are disabled meanwhile
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () => guarded('Could not list projects', () => listProjects(getDb()));
  const refresh = async () => setProjects((await load()) ?? []);
  useEffect(() => {
    let live = true;
    void load().then((list) => {
      if (live) setProjects(list ?? []);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <Dialog label="Projects" title="Projects" onClose={onClose} data-testid="projects-dialog">
      <ul className="project-list">
        {projects.map((p) => (
          <li key={p.id} data-testid={`project-${p.name}`}>
            <span>
              {p.name}
              {p.id === current ? ' (open)' : ''}
            </span>
            <button
              type="button"
              disabled={p.id === current}
              onClick={() => void switchProject(p.id).then(onClose)}
            >
              Open
            </button>
            <button
              type="button"
              onClick={() => {
                void askText('Project name', p.name).then((answer) => {
                  const next = answer?.trim();
                  if (!next) return;
                  // the open project may have changed while the question was up
                  if (p.id === useProjectStore.getState().project.id) {
                    useProjectStore.getState().commit('Rename project', (d) => {
                      d.name = next;
                    });
                    void flushSave().then(refresh);
                  } else {
                    void guarded('Could not rename', () => renameProject(getDb(), p.id, next)).then(
                      refresh,
                    );
                  }
                });
              }}
            >
              Rename
            </button>
            <button
              type="button"
              disabled={p.id === current}
              onClick={() => {
                void askConfirm(`Delete “${p.name}” and its history?`).then((ok) => {
                  if (!ok || p.id === useProjectStore.getState().project.id) return;
                  void guarded('Could not delete', () => deleteProject(getDb(), p.id)).then(
                    refresh,
                  );
                });
              }}
            >
              Delete
            </button>
            <button
              type="button"
              data-testid={`export-project-${p.name}`}
              title="Download this project as a .roomplan file (without its history)"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void exportProject(p.id, p.name).finally(() => setBusy(false));
              }}
            >
              Export
            </button>
          </li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="new-project">New project</label>
        <div className="field-pair">
          <input
            id="new-project"
            data-testid="new-project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            data-testid="create-project"
            disabled={!name.trim()}
            onClick={() => {
              void guarded('Could not create the project', async () => {
                const p = await createProject(getDb(), name.trim());
                await switchProject(p.id);
              }).then(() => {
                setName('');
                onClose();
              });
            }}
          >
            Create
          </button>
        </div>
      </div>
      <div className="field">
        <span>From a file</span>
        <div className="field-pair">
          <button
            type="button"
            data-testid="import-project"
            title="Add a project from a .roomplan file; it starts with an empty history"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            Import…
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          hidden
          accept={`${ROOMPLAN_EXTENSION},application/zip`}
          data-testid="import-project-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            void importProjectFile(file).then((ok) => {
              setBusy(false);
              if (ok) onClose();
              else void refresh();
            });
          }}
        />
      </div>
      <p className="hint">
        Export saves a project with its library items, materials and files as one .roomplan file.
        History is not included: an imported project starts with an empty history.
      </p>
      <StorageSection />
      <DailyCheckSlot />
      <MessageBanner />
    </Dialog>
  );
}
