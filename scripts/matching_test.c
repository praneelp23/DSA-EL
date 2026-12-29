#include "avl.h"
#include <assert.h>

static int check(Candidate *n, int *last) {
    if (!n) return 0;
    int l=check(n->left,last);
    int key=n->score*32+n->slot;
    assert(key>*last);
    *last=key;
    int r=check(n->right,last);
    assert(abs(l-r)<=1 && n->height==1+(l>r?l:r));
    return n->height;
}

int main(void) {
    srand(2026);
    for (int round=0;round<1000;round++) {
        Candidate a[32], *root=NULL;
        for (int i=0;i<32;i++) {
            a[i]=(Candidate){.slot=i,.score=rand()%101,.load=rand()%101,
                             .cores=1+rand()%16,.ram=rand()%32769};
            root=avl_insert(root,&a[i]);
            int last=-1;
            check(root,&last);
        }
        Task t={.need={1+rand()%4,1+rand()%16,rand()%32769,rand()%101}};
        int expected=-1,max=-10000;
        for (int i=0;i<32;i++) {
            Candidate n=a[i];
            if (n.score<t.need.score || n.cores<t.need.cores || n.ram<t.need.ram) continue;
            int rank=t.need.level>=3 ? n.score*(100-n.load) : -2*n.score-n.load;
            if (rank>max) { max=rank; expected=i; }
        }
        assert(select_worker(&t,root)==expected);
    }
    SkipList *q=create_skiplist();
    Candidate only={.slot=1,.cores=4,.ram=4096,.score=50};
    for (int i=0;i<300;i++)
        insert_task(q,(Task){.task_id=i,.priority=i%7,.need={1,1,1,i%2?60:10}});
    for (int parity=0;parity<2;parity++) {
        only.score=50+parity*20;
        for (int priority=6;priority>=0;priority--)
            for (int i=parity;i<300;i+=2) if (i%7==priority) {
                Task out;
                assert(take_matching(q,&out,select_worker,&only)==1);
                assert(out.task_id==i);
            }
    }
    assert(!q->header->forward[0]);
    free_skiplist(q);
    puts("PASS: AVL invariants, 1000 comparisons, 300 priority and FIFO removals");
}

