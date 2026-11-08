import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropsModule } from './PropsModule';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ propsTab: 'properties' });
  useUiStore.getState().clearSelection();
});

afterEach(cleanup);

const tab = (name: 'properties' | 'items') => screen.getByTestId(`props-tab-${name}`);

describe('PropsModule tabs', () => {
  it('starts on Properties with the proper roles', () => {
    render(<PropsModule library={false} />);
    expect(screen.getByRole('tablist', { name: 'Side panel' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Properties', 'Items']);
    expect(tab('properties')).toHaveAttribute('aria-selected', 'true');
    expect(tab('items')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByTestId('properties')).toBeInTheDocument();
    expect(screen.queryByTestId('items-panel')).toBeNull();
    const panel = screen.getByRole('tabpanel', { name: 'Properties' });
    expect(tab('properties')).toHaveAttribute('aria-controls', panel.id);
    expect(panel).not.toHaveAttribute('hidden');
  });

  it('shows the Items panel on click, and keeps the choice in the UI store only', () => {
    render(<PropsModule library={false} />);
    fireEvent.click(tab('items'));
    expect(useUiStore.getState().propsTab).toBe('items');
    expect(screen.getByTestId('items-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('properties')).toBeNull();
    expect(screen.getByRole('tabpanel', { name: 'Items' })).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it('only the selected tab takes Tab', () => {
    render(<PropsModule library={false} />);
    expect(tab('properties').tabIndex).toBe(0);
    expect(tab('items').tabIndex).toBe(-1);
  });

  it('moves and activates with the arrow keys, wrapping, and with Home and End', () => {
    render(<PropsModule library={false} />);
    tab('properties').focus();
    fireEvent.keyDown(tab('properties'), { key: 'ArrowRight' });
    expect(tab('items')).toHaveFocus();
    expect(tab('items')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('items-panel')).toBeInTheDocument();
    fireEvent.keyDown(tab('items'), { key: 'ArrowRight' });
    expect(tab('properties')).toHaveFocus();
    fireEvent.keyDown(tab('properties'), { key: 'ArrowLeft' });
    expect(tab('items')).toHaveFocus();
    fireEvent.keyDown(tab('items'), { key: 'Home' });
    expect(tab('properties')).toHaveFocus();
    expect(tab('properties')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('properties'), { key: 'End' });
    expect(tab('items')).toHaveFocus();
    const other = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    tab('items').dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
    expect(tab('items')).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps the library above the tabs', () => {
    render(<PropsModule library />);
    const library = screen.getByTestId('library-panel');
    const list = screen.getByRole('tablist');
    expect(library.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
