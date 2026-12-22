import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntroSplash, TIMELINE } from './IntroSplash';
import { INTRO_SEEN_KEY, useIntroSeen } from '../hooks/useIntroSeen';

function mockMatchMedia(prefersReduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? prefersReduced : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('IntroSplash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    mockMatchMedia(false);
    document.body.style.overflow = '';
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.sessionStorage.clear();
    document.body.style.overflow = '';
  });

  it('renders the introduction dialog with Skip control and locks body scroll', () => {
    const onFinish = vi.fn();
    render(<IntroSplash onFinish={onFinish} />);

    const dialog = screen.getByRole('dialog', { name: 'HireWise AI introduction' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.getByText('Hire smarter. Decide human.')).toHaveAttribute('aria-live', 'polite');
    expect(document.body.style.overflow).toBe('hidden');
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('calls onFinish and writes session flag when Skip is clicked', () => {
    const onFinish = vi.fn();
    render(<IntroSplash onFinish={onFinish} />);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onFinish).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(TIMELINE.exitFadeMs);
    });

    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
  });

  it('calls onFinish when Escape is pressed', () => {
    const onFinish = vi.fn();
    render(<IntroSplash onFinish={onFinish} />);

    fireEvent.keyDown(window, { key: 'Escape' });

    act(() => {
      vi.advanceTimersByTime(TIMELINE.exitFadeMs);
    });

    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('skips immediately when prefers-reduced-motion: reduce is enabled', () => {
    mockMatchMedia(true);
    const onFinish = vi.fn();
    render(<IntroSplash onFinish={onFinish} />);

    expect(screen.queryByRole('dialog', { name: 'HireWise AI introduction' })).not.toBeInTheDocument();
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('prevents a second show when session flag is already set, unless forceShow is true', () => {
    const firstFinish = vi.fn();
    const { unmount } = render(<IntroSplash onFinish={firstFinish} />);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    act(() => {
      vi.advanceTimersByTime(TIMELINE.exitFadeMs);
    });
    expect(firstFinish).toHaveBeenCalledTimes(1);
    unmount();

    // Second render without forceShow skips immediately
    const secondFinish = vi.fn();
    const second = render(<IntroSplash onFinish={secondFinish} />);
    expect(screen.queryByRole('dialog', { name: 'HireWise AI introduction' })).not.toBeInTheDocument();
    expect(secondFinish).toHaveBeenCalledTimes(1);
    second.unmount();

    // Replaying with forceShow renders the overlay again
    const replayFinish = vi.fn();
    render(<IntroSplash forceShow onFinish={replayFinish} />);
    expect(screen.getByRole('dialog', { name: 'HireWise AI introduction' })).toBeInTheDocument();
    expect(replayFinish).not.toHaveBeenCalled();
  });

  it('manages session flag cleanly via useIntroSeen hook', () => {
    const { result } = renderHook(() => useIntroSeen());
    expect(result.current.seen).toBe(false);

    act(() => {
      result.current.markSeen();
    });
    expect(result.current.seen).toBe(true);
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBe('1');

    act(() => {
      result.current.resetSeen();
    });
    expect(result.current.seen).toBe(false);
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBeNull();
  });
});
