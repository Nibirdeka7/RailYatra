import { useUiStore } from '../../store/ui.store';
import { Drawer } from '../ui/Drawer';
import { AssistantPanel } from './AssistantPanel';

export function AssistantDrawer() {
  const open = useUiStore((s) => s.assistantDrawerOpen);
  const close = useUiStore((s) => s.closeAssistantDrawer);

  return (
    <Drawer
      open={open}
      onClose={close}
      title="Rail Genie Assistant"
      widthClassName="max-w-[440px]"
      hideHeader
    >
      <div className="h-full">
        <AssistantPanel mode="drawer" />
      </div>
    </Drawer>
  );
}
