import React from 'react';
import AdminPageHeader from './AdminPageHeader';

export default function AdminHeader({ title, count, action, actions, ...props }) {
    return (
        <AdminPageHeader
            title={title}
            count={count}
            actions={actions ?? action}
            {...props}
        />
    );
}
