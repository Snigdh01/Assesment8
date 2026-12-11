import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import EnterpriseXPage from '../src/app/page';

global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ accessToken: 'test-token', user: { fullName: 'Aria Vance', role: 'erp_admin', approvalLimit: 1000000 }, data: [] })
  })
) as jest.Mock;

describe('EnterpriseX Frontend Dashboard', () => {
  test('renders EnterpriseX branding, navigation modules, and AI Copilot', () => {
    render(<EnterpriseXPage />);
    expect(screen.getByText('EnterpriseX')).toBeInTheDocument();
    expect(screen.getByText('Executive Pulse')).toBeInTheDocument();
    expect(screen.getByText('Procurement & P2P')).toBeInTheDocument();
    expect(screen.getByText('EnterpriseX Copilot')).toBeInTheDocument();
  });
});
