import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ActionIcon, Button, Drawer, Menu, Modal, SegmentedControl, Select, Stack, TextInput } from '@mantine/core';
import { MonthPickerInput } from '@mantine/dates';
import { Plus } from 'lucide-react';
import { LunaThemeProvider } from '../../../src/renderer/theme';
import '../../../src/renderer/styles.css';

function Controls() {
  const [panel, setPanel] = useState<'modal' | 'drawer' | null>(null);
  const close = () => setPanel(null);
  return <Stack mih="200vh">
    <Button onClick={() => setPanel('modal')}>详情</Button>
    <ActionIcon aria-label="记账" onClick={() => setPanel('drawer')}><Plus /></ActionIcon>
    <TextInput label="备注" />
    <Select label="分类" data={['餐饮', '交通']} />
    <SegmentedControl data={['收入', '支出']} />
    <MonthPickerInput label="月份" />
    <Menu><Menu.Target><Button>更多</Button></Menu.Target>
      <Menu.Dropdown><Menu.Item>编辑</Menu.Item></Menu.Dropdown>
    </Menu>
    <Modal opened={panel === 'modal'} onClose={close} title="账单详情">
      <Button data-autofocus onClick={close}>关闭详情</Button>
    </Modal>
    <Drawer opened={panel === 'drawer'} onClose={close} title="记一笔">
      <TextInput data-autofocus label="金额" />
    </Drawer>
  </Stack>;
}

createRoot(document.getElementById('app')!).render(<LunaThemeProvider><Controls /></LunaThemeProvider>);
