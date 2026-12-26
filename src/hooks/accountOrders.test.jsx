import React from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useAccountOrders, useAccountOrderItems } from './useAccountOrders';
import { Providers } from '@/app/providers';
import OrdersList from '@/components/profile/OrdersList';
import CourseCard from '@/components/cards/CourseCard/CourseCard';
import AddToCartButton from '@/components/ui/AddToCartButton/AddToCartButton';
import { useOrderNotifications } from '@/hooks/useOrderNotifications';
import CartSyncProvider from '@/components/providers/CartSyncProvider';
import { useOrdersStore } from '@/store/useOrdersStore';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import { useCartStore } from '@/store/useCartStore';
import { fetchClientOrders } from '@/lib/client/ordersClientApi';
import {
    fetchClientNotifications,
    updateClientNotifications,
} from '@/lib/client/notificationsClientApi';
import { fetchProfileCartData } from '@/lib/client/profileClientApi';

let mockSession;
jest.mock('next-auth/react',()=>({useSession:()=>mockSession,SessionProvider:({children})=>children}));
jest.mock('@/lib/client/ordersClientApi',()=>({fetchClientOrders:jest.fn()}));
jest.mock('@/lib/client/notificationsClientApi',()=>({
    fetchClientNotifications:jest.fn(),
    updateClientNotifications:jest.fn().mockResolvedValue({success:true}),
}));
jest.mock('@/lib/client/profileClientApi',()=>({setProfileUser:jest.fn(),fetchProfileCartData:jest.fn(),updateProfileCartData:jest.fn().mockResolvedValue({})}));
jest.mock('@/store/useUserMessagesStore',()=>({useUserMessagesStore:Object.assign((selector)=>selector({messages:[],isLoading:false,hasFetched:true,fetchMessages:jest.fn(),setMessagesUser:jest.fn()}),{getState:()=>({fetchMessages:jest.fn(),setMessagesUser:jest.fn()})})}));
jest.mock('next/image',()=>({__esModule:true,default:()=>null}));
jest.mock('next/navigation',()=>({useRouter:()=>({refresh:jest.fn()})}));
jest.mock('@/components/ui/DiscountCountdown/DiscountCountdown',()=>()=>null);
jest.mock('@/components/ui/GradientBorderCard/GradientBorderCard',()=>({children})=><div>{children}</div>);

const course={image:{url:'/course.png'},id:8,type:'course',slug:'course-one',title:'دوره آزمون',price:100};
const other={id:9,type:'course',slug:'course-two',title:'دوره دوم',price:100};
const paid=(id,item)=>({id,documentId:`order-${id}`,paymentStatus:'paid',items:[{...item,courseId:item.id}]});
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
const login=id=>{mockSession=id==null?{status:'unauthenticated',data:null}:{status:'authenticated',data:{user:{id,jwt:`token-${id}`}}};};
const App=()=> <Providers><OrdersList/><CourseCard course={course}/><CartSyncProvider/></Providers>;

beforeEach(()=>{
 jest.clearAllMocks();
 fetchClientOrders.mockReset();
 fetchProfileCartData.mockReset();
 fetchClientNotifications.mockReset();
 login(1);
 useOrdersStore.getState().setOrdersUser(null);
 useNotificationsStore.getState().setNotificationsUser(null);
 useCartStore.setState({items:[],userId:null,hydratedUserId:null,processedOrders:{},appliedCoupon:null});
 fetchProfileCartData.mockResolvedValue({cartData:null});
 fetchClientNotifications.mockResolvedValue({data:[]});
});

test('خروج و ورود بدون بارگذاری مجدد نمایش و مالکیت را عوض می‌کند و سبد حساب دوم درست پاک می‌شود',async()=>{
 fetchClientOrders.mockResolvedValueOnce({data:[paid(11,course)]}).mockResolvedValueOnce({data:[paid(22,other)]});
 const view=render(<App/>);
 await waitFor(()=>expect(screen.getByText('سفارش #۱۱')).toBeTruthy());expect(screen.getByText('مشاهده دوره')).toBeTruthy();
 act(()=>{login(null);view.rerender(<App/>);});expect(screen.queryByText('سفارش #۱۱')).toBeNull();expect(screen.queryByText('مشاهده دوره')).toBeNull();
 fetchProfileCartData.mockResolvedValue({cartData:{state:{items:[course,other]}}});
 act(()=>{login(2);view.rerender(<App/>);});expect(screen.queryByText('سفارش #۱۱')).toBeNull();
 await waitFor(()=>expect(screen.getByText('سفارش #۲۲')).toBeTruthy());
 expect(screen.queryByText('مشاهده دوره')).toBeNull();await waitFor(()=>expect(useCartStore.getState().items).toEqual([course]));
 expect(fetchClientOrders).toHaveBeenCalledTimes(2);
});

test('پاسخ دیرهنگام سفارش و پروفایل حساب اول سبد یا نمایش حساب دوم را عوض نمی‌کند',async()=>{
 const orders=deferred(),profile=deferred();
 fetchClientOrders.mockReturnValueOnce(orders.promise).mockResolvedValueOnce({data:[]});
 fetchProfileCartData.mockReturnValueOnce(profile.promise).mockResolvedValueOnce({cartData:{state:{items:[course]}}});
 const view=render(<App/>);act(()=>{login(2);view.rerender(<App/>);});
 await waitFor(()=>expect(useCartStore.getState().hydratedUserId).toBe(2));
 await act(async()=>{orders.resolve({data:[paid(11,course)]});profile.resolve({cartData:{state:{items:[other]}}});});
 expect(screen.queryByText('سفارش #۱۱')).toBeNull();expect(screen.queryByText('مشاهده دوره')).toBeNull();expect(useCartStore.getState().items).toEqual([course]);
});

function Notifications({ label }) { const { notifications }=useOrderNotifications(); return <span data-testid={label}>{notifications.map(n=>n.id).join(',')}</span>; }
test('اعلان سفارش و دکمهٔ سفارش معلق با تغییر مستقیم حساب، دادهٔ قبلی را نشان نمی‌دهند',async()=>{
 fetchClientOrders.mockResolvedValueOnce({data:[paid(11,course),{id:12,documentId:'pending-one',paymentMethod:'card_to_card',paymentStatus:'pending_payment',items:[course]}]}).mockResolvedValueOnce({data:[]});
 fetchClientNotifications
   .mockResolvedValueOnce({data:[{id:1,documentId:'notif-11',eventKey:'order-11_confirmed',rawId:'order-11',type:'confirmed',title:'تایید شد',notifMessage:'فعال شد',isRead:false,createdAt:new Date().toISOString()}]})
   .mockResolvedValueOnce({data:[]});
 const Page=()=> <Providers><Notifications label="notifications"/><AddToCartButton course={course}/></Providers>;
 const view=render(<Page/>);await waitFor(()=>expect(screen.getByText('منتظر ارسال فیش')).toBeTruthy());
 await waitFor(()=>expect(screen.getByTestId('notifications').textContent).toBe('order-11_confirmed'));
 act(()=>{login(2);view.rerender(<Page/>);});
 expect(screen.queryByText('منتظر ارسال فیش')).toBeNull();expect(screen.getByTestId('notifications').textContent).toBe('');
 await waitFor(()=>expect(useOrdersStore.getState().hasFetched).toBe(true));
 expect(screen.getByRole('button',{name:'افزودن دوره آزمون به سبد خرید'})).toBeTruthy();
});

test('اعلان‌های قدیمی‌تر از یک هفته فیلتر می‌شوند و خواندن اعلان به بک‌اند ارسال می‌گردد',async()=>{
 const recentDate = new Date().toISOString();
 const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
 fetchClientOrders.mockResolvedValue({data:[]});
 fetchClientNotifications.mockResolvedValueOnce({
   data:[
     {id:1,documentId:'notif-recent',eventKey:'order-1_confirmed',rawId:'order-1',type:'confirmed',title:'تایید شد',notifMessage:'جدید',isRead:false,createdAt:recentDate},
     {id:2,documentId:'notif-old',eventKey:'order-2_confirmed',rawId:'order-2',type:'confirmed',title:'قدیمی',notifMessage:'قدیمی',isRead:false,createdAt:eightDaysAgo},
   ],
 });
 const hook = renderHook(() => useOrderNotifications(), { wrapper: Providers });
 await waitFor(() => expect(hook.result.current.hasFetched).toBe(true));
 expect(hook.result.current.notifications.map((n) => n.id)).toEqual(['order-1_confirmed']);
 await act(async () => {
   hook.result.current.markAsRead('order-1_confirmed');
 });
 expect(hook.result.current.notifications).toEqual([]);
 expect(updateClientNotifications).toHaveBeenCalledWith({
   action: 'markAsRead',
   id: 'order-1_confirmed',
 });
});

test('پس از حذف یکی از مشترکان، رفرش تب فقط برای حساب فعلی و یک بار انجام می‌شود',async()=>{
 fetchClientOrders.mockResolvedValue({data:[]});
 const Page=({first})=><Providers>{first && <Notifications label="first"/>}<Notifications label="second"/></Providers>;
 const view=render(<Page first/>);await waitFor(()=>expect(useOrdersStore.getState().hasFetched).toBe(true));
 act(()=>view.rerender(<Page first={false}/>));
 act(()=>{login(2);view.rerender(<Page first={false}/>);});
 await waitFor(()=>expect(useOrdersStore.getState()).toMatchObject({userId:'2',hasFetched:true}));
 const count=fetchClientOrders.mock.calls.length;
 const clock=jest.spyOn(Date,'now').mockReturnValue(Date.now()+120000);
 const visibility=jest.spyOn(document,'visibilityState','get').mockReturnValue('visible');
 try {
  await act(async()=>document.dispatchEvent(new Event('visibilitychange')));
  expect(fetchClientOrders).toHaveBeenCalledTimes(count+1);
  expect(useOrdersStore.getState().userId).toBe('2');
 } finally {clock.mockRestore();visibility.mockRestore();}
});

test('مصرف‌کنندهٔ صرفاً سفارش با تغییر بارگذاری و خطا رندر مجدد نمی‌شود',()=>{
 useOrdersStore.getState().setOrdersUser(1);
 useOrdersStore.setState({orders:[paid(11,course)],hasFetched:true});
 let renders=0;
 const data=renderHook(()=>{renders++;return useAccountOrderItems();});
 const count=renders;
 act(()=>useOrdersStore.setState({isLoading:true,error:'خطای آزمایشی'}));
 act(()=>useOrdersStore.setState({isLoading:false,error:null}));
 expect(renders).toBe(count);expect(data.result.current).toEqual([paid(11,course)]);
 act(()=>useOrdersStore.setState({orders:[paid(22,other)]}));
 expect(renders).toBeGreaterThan(count);expect(data.result.current).toEqual([paid(22,other)]);
});
test('فهرست کامل همچنان تغییر بارگذاری و خطا را دریافت می‌کند',()=>{
 useOrdersStore.getState().setOrdersUser(1);useOrdersStore.setState({hasFetched:true});
 const data=renderHook(()=>useAccountOrders());
 act(()=>useOrdersStore.setState({isLoading:true,error:'خطای آزمایشی'}));
 expect(data.result.current).toMatchObject({isLoading:true,error:'خطای آزمایشی'});
});
test('مصرف‌کنندهٔ صرفاً سفارش پس از بی‌اعتبارشدن حافظه همچنان دوباره دریافت می‌کند',async()=>{
 useOrdersStore.getState().setOrdersUser(1);useOrdersStore.setState({orders:[],hasFetched:true});
 fetchClientOrders.mockResolvedValue({data:[paid(22,other)]});
 const data=renderHook(()=>useAccountOrderItems());
 await act(async()=>useOrdersStore.getState().invalidateOrders());
 expect(fetchClientOrders).toHaveBeenCalledTimes(1);expect(data.result.current).toEqual([paid(22,other)]);
});
