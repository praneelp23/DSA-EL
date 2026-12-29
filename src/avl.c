#include "avl.h"

static int height(Candidate *n) { return n ? n->height : 0; }
static void update(Candidate *n) {
    int l=height(n->left), r=height(n->right);
    n->height=1+(l>r?l:r);
}
static Candidate *rotate_left(Candidate *n) {
    Candidate *p=n->right;
    n->right=p->left;
    p->left=n;
    update(n);
    update(p);
    return p;
}
static Candidate *rotate_right(Candidate *n) {
    Candidate *p=n->left;
    n->left=p->right;
    p->right=n;
    update(n);
    update(p);
    return p;
}
static int before(Candidate *a, Candidate *b) {
    return a->score==b->score ? a->slot<b->slot : a->score<b->score;
}
Candidate *avl_insert(Candidate *r, Candidate *n) {
    if (!r) { n->height=1; return n; }
    if (before(n,r)) r->left=avl_insert(r->left,n);
    else r->right=avl_insert(r->right,n);
    int balance=height(r->left)-height(r->right);
    if (balance>1) {
        if (!before(n,r->left)) r->left=rotate_left(r->left);
        return rotate_right(r);
    }
    if (balance< -1) {
        if (before(n,r->right)) r->right=rotate_right(r->right);
        return rotate_left(r);
    }
    update(r);
    return r;
}

/* Heavy tasks maximize available processing power. Light tasks minimize
 * excess capability plus half the CPU load. Prune by score bounds. */
static void search(Candidate *n, Requirements q, int *best, int *slot) {
    if (!n) return;
    if (n->score<q.score) {
        search(n->right,q,best,slot);
        return;
    }
    int heavy=q.level>=3;
    search(heavy?n->right:n->left,q,best,slot);
    int rank=heavy ? n->score*(100-n->load) : -2*n->score-n->load;
    if (n->cores>=q.cores && n->ram>=q.ram &&
        (rank>*best || (rank==*best && n->slot<*slot))) {
        *best=rank;
        *slot=n->slot;
    }
    if ((heavy ? n->score*100 : -2*n->score)>=*best)
        search(heavy?n->left:n->right,q,best,slot);
}
int select_worker(const Task *t, void *root) {
    int best=-10000, slot=-1;
    search(root,t->need,&best,&slot);
    return slot;
}
