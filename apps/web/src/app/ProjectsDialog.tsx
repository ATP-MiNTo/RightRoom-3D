import { useEffect, useState } from 'react';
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
import { flushSave, switchProject } from './bootstrap';

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState('');
  const current = useProjectStore((s) => s.project.id);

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
    <div className="dialog" role="dialog" aria-label="Projects" data-testid="projects-dialog">
      <h3>Projects</h3>
      <ul>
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
                const next = window.prompt('Project name', p.name)?.trim();
                if (!next) return;
                if (p.id === current) {
                  useProjectStore.getState().commit('Rename project', (d) => {
                    d.name = next;
                  });
                  void flushSave().then(refresh);
                } else {
                  void guarded('Could not rename', () => renameProject(getDb(), p.id, next)).then(
                    refresh,
                  );
                }
              }}
            >
              Rename
            </button>
            <button
              type="button"
              disabled={p.id === current}
              onClick={() => {
                if (window.confirm(`Delete “${p.name}” and its history?`))
                  void guarded('Could not delete', () => deleteProject(getDb(), p.id)).then(
                    refresh,
                  );
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="new-project">New project</label>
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
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
