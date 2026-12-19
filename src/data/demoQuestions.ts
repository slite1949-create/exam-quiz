import type { DraftQuestion } from '../types';

export const DEMO_BANK_NAME = '示例题库 · 计算机基础与通识';

export const DEMO_QUESTIONS: DraftQuestion[] = [
  {
    type: 'single',
    stem: '在 HTTP 协议中，状态码 404 表示的含义是？',
    options: [
      { key: 'A', text: '请求成功' },
      { key: 'B', text: '服务器内部错误' },
      { key: 'C', text: '未找到请求的资源' },
      { key: 'D', text: '没有访问权限' },
    ],
    answer: 'C',
    explanation: 'HTTP 404 Not Found 表示服务器无法找到客户端所请求的资源；200 为成功，403 为无权限，500 为服务器内部错误。',
  },
  {
    type: 'single',
    stem: '下列数据结构中，遵循「先进先出（FIFO）」原则的是？',
    options: [
      { key: 'A', text: '栈（Stack）' },
      { key: 'B', text: '队列（Queue）' },
      { key: 'C', text: '二叉树（Binary Tree）' },
      { key: 'D', text: '哈希表（Hash Table）' },
    ],
    answer: 'B',
    explanation: '队列（Queue）遵循先进先出（First In First Out），而栈（Stack）遵循后进先出（LIFO）。',
  },
  {
    type: 'single',
    stem: '快速排序在平均情况下的时间复杂度是？',
    options: [
      { key: 'A', text: 'O(n)' },
      { key: 'B', text: 'O(n log n)' },
      { key: 'C', text: 'O(n²)' },
      { key: 'D', text: 'O(log n)' },
    ],
    answer: 'B',
    explanation: '快速排序平均时间复杂度为 O(n log n)，最坏情况（每次划分极不平衡时）退化为 O(n²)。',
  },
  {
    type: 'multiple',
    stem: '以下哪些属于操作系统中产生死锁的四个必要条件？',
    options: [
      { key: 'A', text: '互斥条件' },
      { key: 'B', text: '占有并等待（请求与保持）' },
      { key: 'C', text: '不可剥夺条件' },
      { key: 'D', text: '循环等待条件' },
    ],
    answer: 'ABCD',
    explanation: '死锁的四个必要条件为：互斥、占有并等待、不可剥夺、循环等待。破坏其中任意一个条件即可预防死锁。',
  },
  {
    type: 'multiple',
    stem: '关于 TCP 与 UDP 协议的对比，下列说法正确的有？',
    options: [
      { key: 'A', text: 'TCP 是面向连接的可靠传输协议' },
      { key: 'B', text: 'UDP 是无连接的，首部开销比 TCP 小' },
      { key: 'C', text: 'TCP 通过三次握手建立连接' },
      { key: 'D', text: 'UDP 支持流量控制和拥塞控制' },
    ],
    answer: 'ABC',
    explanation: 'TCP 提供连接管理（三次握手/四次挥手）、可靠交付、流量控制与拥塞控制；UDP 不提供可靠交付，也没有拥塞控制，但开销更小、延迟更低。',
  },
  {
    type: 'multiple',
    stem: '在关系型数据库事务的 ACID 特性中，包含以下哪几项？',
    options: [
      { key: 'A', text: '原子性（Atomicity）' },
      { key: 'B', text: '一致性（Consistency）' },
      { key: 'C', text: '隔离性（Isolation）' },
      { key: 'D', text: '可扩展性（Scalability）' },
    ],
    answer: 'ABC',
    explanation: 'ACID 分别是原子性（Atomicity）、一致性（Consistency）、隔离性（Isolation）和持久性（Durability）。',
  },
  {
    type: 'judge',
    stem: '在二分查找算法中，待查找的线性表必须是有序存储且支持随机访问的。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' },
    ],
    answer: '正确',
    explanation: '二分查找要求元素有序且能通过下标 O(1) 访问中间元素（如顺序表/数组）；链表虽有序但无法 O(1) 定位中点。',
  },
  {
    type: 'judge',
    stem: 'HTTPS 协议默认使用的端口号是 80。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' },
    ],
    answer: '错误',
    explanation: 'HTTP 默认端口是 80，而 HTTPS 默认端口是 443。',
  },
  {
    type: 'judge',
    stem: '进程是操作系统进行资源分配的基本单位，线程是 CPU 调度的基本单位。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' },
    ],
    answer: '正确',
    explanation: '同一进程内的多个线程共享该进程的地址空间和系统资源，线程独立作为处理机调度的基本单位。',
  },
  {
    type: 'short',
    stem: '简述进程与线程的主要区别（至少答出 3 点）。',
    options: [],
    answer: '1. 资源分配：进程是资源分配的基本单位，线程是 CPU 调度的基本单位；2. 地址空间：进程拥有独立地址空间，同一进程内的线程共享内存空间；3. 切换开销：线程上下文切换开销远小于进程；4. 健壮性：一个进程崩溃通常不影响其他进程，而一个线程崩溃可能导致整个进程终止。',
    explanation: '答题要点可围绕「资源拥有」「调度单位」「通信与共享」「切换开销」「独立性与健壮性」展开，答出 3 点以上即可判对。',
  },
  {
    type: 'short',
    stem: '填空：TCP 建立连接需要经过 ____ 次握手，断开连接需要经过 ____ 次挥手。',
    options: [],
    answer: '三（3）；四（4）',
    explanation: '建立连接为三次握手（SYN -> SYN+ACK -> ACK），关闭连接因全双工通信需四次挥手（FIN -> ACK -> FIN -> ACK）。',
  },
];
