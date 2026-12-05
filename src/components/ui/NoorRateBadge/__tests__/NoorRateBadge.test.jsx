import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import NoorRateBadge from '../NoorRateBadge';
import { useDisplayRate } from '@/context/DisplayRateContext';

jest.mock('@/context/DisplayRateContext', () => ({
  useDisplayRate: jest.fn(),
}));

describe('NoorRateBadge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('returns null when tomanPerNoor is null or 0', () => {
    useDisplayRate.mockReturnValue({ tomanPerNoor: null });
    const { container, rerender } = render(<NoorRateBadge />);
    expect(container.firstChild).toBeNull();

    useDisplayRate.mockReturnValue({ tomanPerNoor: 0 });
    rerender(<NoorRateBadge />);
    expect(container.firstChild).toBeNull();
  });

  test('displays dynamic rate and toggles tooltip on click and Escape', () => {
    useDisplayRate.mockReturnValue({ tomanPerNoor: 100 });
    render(<NoorRateBadge />);

    const button = screen.getByRole('button', { name: /۱ نور = ۱۰۰ تومان/ });
    expect(button).toBeInTheDocument();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.click(button);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('هر ۱ نور معادل ۱۰۰ تومان است');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('opens tooltip on mouse enter and closes on mouse leave', () => {
    useDisplayRate.mockReturnValue({ tomanPerNoor: 1 });
    render(<NoorRateBadge />);

    const button = screen.getByRole('button', { name: /۱ نور = ۱ تومان/ });
    fireEvent.mouseEnter(button.parentElement);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.mouseLeave(button.parentElement);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('renders whatIsNoor variant even without rate and includes rate when available', () => {
    useDisplayRate.mockReturnValue({ tomanPerNoor: null });
    const { rerender } = render(<NoorRateBadge variant="whatIsNoor" />);

    const button = screen.getByRole('button', { name: /نور چیست؟/ });
    fireEvent.click(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('واحد اعتبار و پرداخت در طرح الهی');

    useDisplayRate.mockReturnValue({ tomanPerNoor: 100 });
    rerender(<NoorRateBadge variant="whatIsNoor" />);
    expect(screen.getByRole('tooltip')).toHaveTextContent('هر ۱ نور معادل ۱۰۰ تومان است');
  });
});
