import { render, screen } from '@testing-library/react';
import React from 'react';
import { expect, test } from 'vitest';

import App from './App';
import { AlarmStoreProvider } from './context/AlarmStoreContext';
import AlarmsPage from './pages/AlarmsPage';

test('renders App shell without crashing', () => {
  const { baseElement } = render(<App />);
  expect(baseElement).toBeDefined();
});

test('renders AlarmsPage with initial mock alarms', () => {
  render(
    <AlarmStoreProvider>
      <AlarmsPage />
    </AlarmStoreProvider>,
  );
  expect(screen.getByText('07:10')).toBeInTheDocument();
  expect(screen.getByText('15:30')).toBeInTheDocument();
  expect(screen.getByText('18:25')).toBeInTheDocument();
});
